"""Train the failure-prediction model and write artifacts + metrics.

Run from backend/:  python -m app.ml.train
Outputs (backend/artifacts/): model.json, iforest.joblib, feature_list.json,
sensor_stats.json, metrics.json
"""

from __future__ import annotations

import json
import logging
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import IsolationForest
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
)

from app.ml.constants import CLASSES, COMPONENTS, HORIZON_HOURS, SENSORS
from app.ml.data import load_raw
from app.ml.features import build_features, feature_columns
from app.ml.labels import make_labels

log = logging.getLogger(__name__)
ART_DIR = Path(__file__).resolve().parents[2] / "artifacts"
SEED = 42

TRAIN_END = pd.Timestamp("2015-09-01")
VAL_END = pd.Timestamp("2015-11-01")
# Sensor guardrails: a 24 h or 3 h mean this many healthy-fleet std devs from normal
GUARD_YELLOW_Z = 4.0
GUARD_RED_Z = 8.0
# Latest-reading guardrail: the newest single reading this many hourly std devs from normal
GUARD_LATEST_YELLOW_Z = 4.0
GUARD_LATEST_RED_Z = 5.0
IFOREST_COLS = [f"{s}_mean_3h" for s in SENSORS] + [f"{s}_std_3h" for s in SENSORS]


def binary_metrics(y_true: np.ndarray, risk: np.ndarray, thr: float) -> dict:
    pred = (risk >= thr).astype(int)
    return {
        "precision": round(float(precision_score(y_true, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
        "pr_auc": round(float(average_precision_score(y_true, risk)), 4),
        "confusion": confusion_matrix(y_true, pred, labels=[0, 1]).tolist(),
        "support_pos": int(y_true.sum()),
        "support_total": int(len(y_true)),
    }


def sensor_z(feats: pd.DataFrame, stats: dict) -> pd.DataFrame:
    """Largest |z| per sensor over the 24 h and 3 h means, vs. healthy-fleet stats."""
    out = {}
    for s in SENSORS:
        z24 = (feats[f"{s}_mean_24h"] - stats[s]["mean"]).abs() / stats[s]["std_24h"]
        z3 = (feats[f"{s}_mean_3h"] - stats[s]["mean"]).abs() / stats[s]["std_3h"]
        out[s] = np.maximum(z24, z3)
    return pd.DataFrame(out, index=feats.index)


def tune_thresholds(y_true: np.ndarray, risk: np.ndarray) -> tuple[float, float]:
    """red = threshold with best F1 on validation.

    yellow = the lower of (highest threshold keeping recall >= 0.95) and red / 2, so the
    "watch" band is wide enough to be useful on the dashboard.
    """
    p, r, t = precision_recall_curve(y_true, risk)
    f1 = 2 * p[:-1] * r[:-1] / np.clip(p[:-1] + r[:-1], 1e-9, None)
    red = float(t[int(np.argmax(f1))])
    ok = np.where(r[:-1] >= 0.95)[0]
    yellow = float(t[ok.max()]) if len(ok) else red / 2
    yellow = min(yellow, red * 0.5)
    return round(yellow, 4), round(red, 4)


def git_sha() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "unknown"


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    t0 = time.time()
    raw = load_raw()
    feats = build_features(raw["telemetry"], raw["errors"], raw["maintenance"], raw["machines"])
    feats["label"] = make_labels(feats, raw["failures"]).to_numpy()
    log.info("features %s in %.1fs, positives %d", feats.shape, time.time() - t0, (feats.label > 0).sum())

    cols = feature_columns()
    # drop the first 2 days of the year (incomplete 48 h windows)
    feats = feats[feats["datetime"] >= feats["datetime"].min() + pd.Timedelta("48h")]
    train = feats[feats["datetime"] < TRAIN_END]
    val = feats[(feats["datetime"] >= TRAIN_END) & (feats["datetime"] < VAL_END)]
    test = feats[feats["datetime"] >= VAL_END]

    # subsample negatives (every 3rd hour) to speed up training, keep all positives
    rng = np.random.default_rng(SEED)
    keep = (train["label"] > 0) | (rng.random(len(train)) < 1 / 3)
    tr = train[keep]

    counts = np.bincount(tr["label"], minlength=len(CLASSES))
    class_w = {k: float(np.sqrt(counts[0] / max(counts[k], 1))) if k else 1.0 for k in range(len(CLASSES))}
    w = tr["label"].map(class_w).to_numpy()
    log.info("train rows %d (class counts %s), weights %s", len(tr), counts.tolist(), class_w)

    model = xgb.XGBClassifier(
        objective="multi:softprob",
        num_class=len(CLASSES),
        n_estimators=600,
        max_depth=6,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=2,
        tree_method="hist",
        eval_metric="mlogloss",
        early_stopping_rounds=40,
        random_state=SEED,
        n_jobs=-1,
    )
    model.fit(tr[cols], tr["label"], sample_weight=w, eval_set=[(val[cols], val["label"])], verbose=False)
    log.info("best iteration %s", model.best_iteration)

    def risk_of(df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        pr = model.predict_proba(df[cols])
        return 1.0 - pr[:, 0], pr

    val_risk, _ = risk_of(val)
    yellow, red = tune_thresholds((val["label"] > 0).to_numpy().astype(int), val_risk)
    test_risk, test_pr = risk_of(test)
    y_test = (test["label"] > 0).to_numpy().astype(int)
    binary = binary_metrics(y_test, test_risk, red)

    # per component: among rows flagged red, is the predicted component right?
    pred_cls = np.where(test_risk >= red, 1 + np.argmax(test_pr[:, 1:], axis=1), 0)
    per_comp = {}
    for k, c in enumerate(COMPONENTS, start=1):
        yt, yp = (test["label"].to_numpy() == k), (pred_cls == k)
        per_comp[c] = {
            "precision": round(float(precision_score(yt, yp, zero_division=0)), 4),
            "recall": round(float(recall_score(yt, yp, zero_division=0)), 4),
            "f1": round(float(f1_score(yt, yp, zero_division=0)), 4),
            "support": int(yt.sum()),
        }

    # failure-event level: share of test failures that got a red flag in the 24 h before
    fails = raw["failures"]
    fails = fails[fails["datetime"] >= VAL_END].drop_duplicates(["machineID", "datetime"])
    tt = test.assign(risk=test_risk)
    caught, leads = 0, []
    for _, f in fails.iterrows():
        w24 = tt[
            (tt.machineID == f.machineID)
            & (tt.datetime < f.datetime)
            & (tt.datetime >= f.datetime - pd.Timedelta("24h"))
        ]
        hit = w24[w24.risk >= red]
        if len(hit):
            caught += 1
            leads.append((f.datetime - hit.datetime.min()) / pd.Timedelta("1h"))
    events = {
        "failures": int(len(fails)),
        "caught": caught,
        "event_recall": round(caught / max(len(fails), 1), 4),
        "avg_lead_hours": round(float(np.mean(leads)), 1) if leads else 0.0,
    }

    # baseline: any sensor's 24 h mean more than 2 std from the training mean
    mu = train[[f"{s}_mean_24h" for s in SENSORS]].mean()
    sd = train[[f"{s}_mean_24h" for s in SENSORS]].std()
    z = ((test[mu.index] - mu) / sd).abs().max(axis=1).to_numpy()
    base = binary_metrics(y_test, z / (z.max() + 1e-9), 2.0 / (z.max() + 1e-9))

    # anomaly model on sensor features of healthy rows
    iso = IsolationForest(n_estimators=200, contamination=0.02, random_state=SEED)
    healthy = train[train["label"] == 0][IFOREST_COLS].sample(60000, random_state=SEED)
    iso.fit(healthy)

    # healthy-fleet stats per sensor: used for guardrails, explanations and imputation
    hz = train[train["label"] == 0]
    sensor_stats = {
        s: {
            "mean": round(float(hz[f"{s}_mean_24h"].mean()), 3),
            "std_24h": round(float(hz[f"{s}_mean_24h"].std()), 3),
            "std_3h": round(float(hz[f"{s}_mean_3h"].std()), 3),
            "median": round(float(raw["telemetry"][s].median()), 3),
            "min": round(float(raw["telemetry"][s].min()), 3),
            "max": round(float(raw["telemetry"][s].max()), 3),
            "std_1h": round(float(raw["telemetry"].loc[raw["telemetry"]["datetime"] < TRAIN_END, s].std()), 3),
        }
        for s in SENSORS
    }
    guard = {
        "yellow_z": GUARD_YELLOW_Z,
        "red_z": GUARD_RED_Z,
        "latest_yellow_z": GUARD_LATEST_YELLOW_Z,
        "latest_red_z": GUARD_LATEST_RED_Z,
    }
    zmax = sensor_z(test, sensor_stats).max(axis=1).to_numpy()
    zlast = np.max([(test[f"{s}_last"] - sensor_stats[s]["mean"]).abs() / sensor_stats[s]["std_1h"] for s in SENSORS], axis=0)
    served_risk = np.where((zmax >= GUARD_RED_Z) | (zlast >= GUARD_LATEST_RED_Z), np.maximum(test_risk, red), test_risk)
    served = binary_metrics(y_test, served_risk, red)

    ART_DIR.mkdir(parents=True, exist_ok=True)
    model.save_model(ART_DIR / "model.json")
    joblib.dump({"model": iso, "columns": IFOREST_COLS}, ART_DIR / "iforest.joblib")
    (ART_DIR / "feature_list.json").write_text(json.dumps(cols, indent=2))
    (ART_DIR / "sensor_stats.json").write_text(json.dumps(sensor_stats, indent=2))
    metrics = {
        "trained_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "git_sha": git_sha(),
        "horizon_hours": HORIZON_HOURS,
        "train_period": f"2015-01-03..{(TRAIN_END - pd.Timedelta('1D')).date()}",
        "val_period": f"{TRAIN_END.date()}..{(VAL_END - pd.Timedelta('1D')).date()}",
        "test_period": f"{VAL_END.date()}..2016-01-01",
        "best_iteration": int(model.best_iteration),
        "thresholds": {"yellow": yellow, "red": red},
        "binary": served,
        "model_only": binary,
        "guardrails": guard,
        "per_component": per_comp,
        "events": events,
        "baseline": {"name": "any sensor 24 h mean z-score > 2", **{k: base[k] for k in ("precision", "recall", "f1")}},
    }
    (ART_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2))
    log.info(
        "metrics: %s", json.dumps({k: metrics[k] for k in ("thresholds", "binary", "model_only", "events", "baseline")})
    )
    log.info("done in %.1fs", time.time() - t0)


if __name__ == "__main__":
    main()
