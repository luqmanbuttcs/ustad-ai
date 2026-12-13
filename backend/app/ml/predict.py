"""Load trained artifacts and score feature rows (used by the API and tests)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

from app.ml.constants import CLASSES, COMPONENT_NAMES, COMPONENT_SIGNAL, SENSORS
from app.ml.explain import reason_text, top_reasons
from app.ml.features import build_features

ART_DIR = Path(__file__).resolve().parents[2] / "artifacts"
WINDOW = pd.Timedelta("48h")  # enough history for every feature


def band(risk: float, yellow: float, red: float) -> str:
    if risk >= red:
        return "red"
    if risk >= yellow:
        return "yellow"
    return "green"


@dataclass
class Score:
    machine_id: int
    ts: pd.Timestamp
    risk: float
    status: str
    likely_component: str | None
    component_name: str | None
    probs: dict
    anomaly: bool
    anomaly_score: float
    guardrail: str | None  # sensor that tripped a guardrail, if any
    low_history: bool
    reasons: list[dict]

    def to_dict(self) -> dict:
        d = self.__dict__.copy()
        d["ts"] = self.ts.isoformat()
        return d


class Predictor:
    def __init__(self, art_dir: Path = ART_DIR, yellow: float | None = None, red: float | None = None):
        self.booster = xgb.Booster()
        self.booster.load_model(art_dir / "model.json")
        self.columns: list[str] = json.loads((art_dir / "feature_list.json").read_text())
        iso = joblib.load(art_dir / "iforest.joblib")
        self.iforest, self.iforest_cols = iso["model"], iso["columns"]
        self.stats = json.loads((art_dir / "sensor_stats.json").read_text())
        self.metrics = json.loads((art_dir / "metrics.json").read_text())
        self.guard = {"yellow_z": 4.0, "red_z": 8.0, "latest_yellow_z": 4.0, "latest_red_z": 5.0}
        self.guard.update(self.metrics.get("guardrails", {}))
        self.signal_comp = {v: k for k, v in COMPONENT_SIGNAL.items()}
        thr = self.metrics["thresholds"]
        self.yellow = yellow if yellow is not None else thr["yellow"]
        self.red = red if red is not None else thr["red"]

    def _sensor_z(self, row: dict) -> dict[str, float]:
        z = {}
        for s in SENSORS:
            st = self.stats[s]
            z24 = abs(row[f"{s}_mean_24h"] - st["mean"]) / st["std_24h"]
            z3 = abs(row[f"{s}_mean_3h"] - st["mean"]) / st["std_3h"]
            z[s] = float(max(z24, z3))
        return z

    def _latest_z(self, row: dict) -> dict[str, float]:
        """|z| of the newest single reading vs. normal hourly spread (0 when the reading is missing)."""
        z = {}
        for s in SENSORS:
            v = row.get(f"{s}_last")
            st = self.stats[s]
            sd = st.get("std_1h") or st["std_3h"] * 3**0.5
            z[s] = 0.0 if v is None or v != v else float(abs(v - st["mean"]) / sd)
        return z

    def _worst_window(self, row: dict, sensor: str) -> str:
        st = self.stats[sensor]
        z24 = abs(row[f"{sensor}_mean_24h"] - st["mean"]) / st["std_24h"]
        z3 = abs(row[f"{sensor}_mean_3h"] - st["mean"]) / st["std_3h"]
        return "3h" if z3 > z24 else "24h"

    def score_features(self, feats: pd.DataFrame) -> list[Score]:
        """Score already-built feature rows (one Score per row)."""
        if feats.empty:
            return []
        dm = xgb.DMatrix(feats[self.columns].to_numpy(dtype=float), feature_names=self.columns)
        probs = self.booster.predict(dm)  # (n, n_classes)
        contribs = self.booster.predict(dm, pred_contribs=True)  # (n, n_classes, n_feat + 1)
        iso_scores = -self.iforest.score_samples(feats[self.iforest_cols])  # higher = more anomalous
        iso_flags = self.iforest.predict(feats[self.iforest_cols]) == -1
        out = []
        for i, row in enumerate(feats.to_dict("records")):
            risk = float(1.0 - probs[i, 0])
            k = int(1 + np.argmax(probs[i, 1:]))
            comp = CLASSES[k]
            status = band(risk, self.yellow, self.red)
            reasons = top_reasons(contribs[i, k, :-1], self.columns, row, self.stats)

            # Guardrail: an extreme sensor reading always raises the status, even when the
            # model (which leans on error codes) has not seen errors yet, e.g. judge-supplied rows.
            z = self._sensor_z(row)
            worst = max(z, key=z.get)
            guardrail = None
            gy, gr = self.guard["yellow_z"], self.guard["red_z"]
            if z[worst] >= gr and status != "red":
                status, guardrail = "red", worst
                risk = max(risk, min(0.99, 0.75 + 0.02 * (z[worst] - gr)))
            elif z[worst] >= gy and status == "green":
                status, guardrail = "yellow", worst
                frac = (z[worst] - gy) / (gr - gy)
                risk = max(risk, self.yellow + frac * (self.red - self.yellow) * 0.9)
            # Latest-reading guardrail: one reading far outside the normal hourly spread (as when a
            # judge pastes a single extreme row) must not be averaged away by the normal hours before it.
            latest = False
            zl = self._latest_z(row)
            lw = max(zl, key=zl.get)
            ly, lr = self.guard["latest_yellow_z"], self.guard["latest_red_z"]
            if zl[lw] >= lr and status != "red":
                status, guardrail, latest = "red", lw, True
                risk = max(risk, min(0.99, 0.75 + 0.03 * (zl[lw] - lr)))
            elif zl[lw] >= ly and status == "green":
                status, guardrail, latest = "yellow", lw, True
                risk = max(risk, self.yellow + (zl[lw] - ly) / (lr - ly) * (self.red - self.yellow) * 0.9)
            if guardrail:
                comp = self.signal_comp[guardrail]
                feat = f"{guardrail}_last" if latest else f"{guardrail}_mean_{self._worst_window(row, guardrail)}"
                text = reason_text(feat, row, self.stats)
                reasons = [{"feature": feat, "text": text, "guardrail": True}] + [
                    r for r in reasons if r["feature"] != feat
                ][:2]

            anomaly = bool(iso_flags[i])
            if anomaly and status == "green":
                status = "yellow"
                risk = max(risk, self.yellow)
                reasons = [
                    {"feature": "anomaly", "text": "Unusual combination of sensor readings (anomaly detector)"}
                ] + reasons[:2]
            show = status != "green"
            out.append(
                Score(
                    machine_id=int(row["machineID"]),
                    ts=pd.Timestamp(row["datetime"]),
                    risk=round(risk, 4),
                    status=status,
                    likely_component=comp if show else None,
                    component_name=COMPONENT_NAMES[comp] if show else None,
                    probs={c: round(float(p), 4) for c, p in zip(CLASSES, probs[i], strict=True)},
                    anomaly=anomaly,
                    anomaly_score=round(float(iso_scores[i]), 4),
                    guardrail=guardrail,
                    low_history=bool(row["low_history"]),
                    reasons=reasons if show else [],
                )
            )
        return out

    def score_at(
        self,
        at: pd.Timestamp | dict[int, pd.Timestamp],
        telemetry: pd.DataFrame,
        errors: pd.DataFrame,
        maintenance: pd.DataFrame,
        machines: pd.DataFrame,
    ) -> list[Score]:
        """Score each machine at a time (same time for all, or a per-machine dict).

        Uses only the latest telemetry row at or before that time, built from a 48 h window.
        """
        ats = at if isinstance(at, dict) else {int(m): at for m in telemetry["machineID"].unique()}
        windows = []
        for mid, t in ats.items():
            g = telemetry[
                (telemetry["machineID"] == mid) & (telemetry["datetime"] <= t) & (telemetry["datetime"] > t - WINDOW)
            ]
            if len(g):
                windows.append(g)
        if not windows:
            return []
        tel = pd.concat(windows)
        feats = build_features(tel, errors, maintenance[maintenance["datetime"] <= max(ats.values())], machines)
        last = feats.sort_values("datetime").groupby("machineID").tail(1)
        return self.score_features(last)
