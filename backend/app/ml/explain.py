"""Turn model contributions into short, human sentences ("Vibration up 42 % in 24 h")."""

from __future__ import annotations

import numpy as np

from app.ml.constants import COMPONENT_NAMES, SENSOR_LABELS, SENSORS

# Features that are true but not useful as a "why" for a technician.
_SKIP_PREFIXES = ("model_", "age")


def reason_text(feature: str, row: dict, stats: dict) -> str | None:
    """English sentence for one feature of one scored row, or None to skip it."""
    if feature.startswith(_SKIP_PREFIXES):
        return None
    for s in SENSORS:
        if feature.startswith(s + "_"):
            label = SENSOR_LABELS[s]
            normal = stats[s]["mean"]
            m24 = row[f"{s}_mean_24h"]
            if feature.endswith("delta_24h_pct"):
                pct = row[feature] * 100
                if abs(pct) < 10:
                    return None
                word = "up" if pct >= 0 else "down"
                return f"{label} {word} {abs(pct):.0f}% vs previous 24 h (now {m24:.1f})"
            if "std" in feature:
                return f"{label} unstable: swings of ±{row[feature]:.1f} ({'3 h' if '3h' in feature else '24 h'})"
            val = row[feature]
            if feature.endswith("_last"):
                pct = (val - normal) / normal * 100
                word = "above" if pct >= 0 else "below"
                return f"{label} latest reading {val:.1f}, {abs(pct):.0f}% {word} normal ({normal:.1f})"
            window = "3 h" if "3h" in feature else "24 h"
            pct = (val - normal) / normal * 100
            if abs(pct) < 5:
                return None
            word = "above" if pct >= 0 else "below"
            return f"{label} {window} average {val:.1f}, {abs(pct):.0f}% {word} normal ({normal:.1f})"
    if feature.startswith("error") and feature.endswith("_count_24h"):
        n = int(row[feature])
        if n == 0:
            return None
        code = "E" + feature[len("error")]
        return f"{n}× error {code} in the last 24 h"
    if feature == "errors_total_24h":
        n = int(row[feature])
        return f"{n} error codes in the last 24 h" if n else None
    if feature.startswith("hours_since_") and feature.endswith("_replaced"):
        comp = feature[len("hours_since_") : -len("_replaced")]
        days = row[feature] / 24
        name = COMPONENT_NAMES.get(comp, comp)
        if days >= 365:
            return f"{name} not replaced in over a year"
        return f"{name} last replaced {days:.0f} days ago"
    return None


def top_reasons(contribs: np.ndarray, columns: list[str], row: dict, stats: dict, k: int = 3) -> list[dict]:
    """contribs: SHAP-style contributions for the predicted failure class (len = n_features)."""
    order = np.argsort(-contribs)
    out: list[dict] = []
    for i in order:
        if contribs[i] <= 0:
            break
        feat = columns[i]
        text = reason_text(feat, row, stats)
        if text is None:
            continue
        item = {"feature": feat, "text": text, "shap": round(float(contribs[i]), 4)}
        if feat.endswith("delta_24h_pct"):
            item["pct_change"] = round(float(row[feat]) * 100, 1)
        out.append(item)
        if len(out) == k:
            break
    return out
