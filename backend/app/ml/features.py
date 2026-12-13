"""Feature engineering shared by training and live scoring.

One function, `build_features`, is used both for training (full year of telemetry)
and for live scoring (a 48 h window per machine). Every window is time-based, so
missing hours in judge-supplied rows do not break anything, and a feature at time t
only uses data at or before t (maintenance strictly before t).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.ml.constants import COMPONENTS, ERROR_CODES, MODELS, SENSORS

MAX_HOURS_SINCE = 8760.0  # cap "hours since replacement" at one year


# Newest raw reading per sensor: used by the latest-reading guardrail and explanations, not by the model.
LAST_COLUMNS = [f"{s}_last" for s in SENSORS]


def feature_columns() -> list[str]:
    cols: list[str] = []
    for s in SENSORS:
        cols += [f"{s}_mean_3h", f"{s}_std_3h", f"{s}_mean_24h", f"{s}_std_24h", f"{s}_delta_24h_pct"]
    cols += [f"{e}_count_24h" for e in ERROR_CODES] + ["errors_total_24h"]
    cols += [f"hours_since_{c}_replaced" for c in COMPONENTS]
    cols += ["age"] + [f"model_{m}" for m in MODELS]
    return cols


def _sensor_features(g: pd.DataFrame) -> pd.DataFrame:
    """Rolling sensor features for ONE machine. `g` is sorted by datetime."""
    s = g.set_index("datetime")[SENSORS]
    out = {}
    r3, r24, r48 = s.rolling("3h"), s.rolling("24h"), s.rolling("48h")
    m3, sd3 = r3.mean(), r3.std().fillna(0.0)
    m24, sd24 = r24.mean(), r24.std().fillna(0.0)
    sum24, cnt24 = r24.sum(), r24.count()
    sum48, cnt48 = r48.sum(), r48.count()
    prev_cnt = cnt48 - cnt24
    prev_mean = (sum48 - sum24) / prev_cnt.replace(0, np.nan)
    delta = ((m24 - prev_mean) / prev_mean).fillna(0.0)
    for c in SENSORS:
        out[f"{c}_mean_3h"] = m3[c].to_numpy()
        out[f"{c}_std_3h"] = sd3[c].to_numpy()
        out[f"{c}_mean_24h"] = m24[c].to_numpy()
        out[f"{c}_std_24h"] = sd24[c].to_numpy()
        out[f"{c}_delta_24h_pct"] = delta[c].to_numpy()
    out["history_hours"] = cnt48[SENSORS[0]].to_numpy()
    return pd.DataFrame(out, index=g.index)


def _error_counts(ts: np.ndarray, err_ts: np.ndarray) -> np.ndarray:
    """Number of events with time in (t-24h, t] for every t in ts."""
    if len(err_ts) == 0:
        return np.zeros(len(ts), dtype=float)
    err_ts = np.sort(err_ts)
    hi = np.searchsorted(err_ts, ts, side="right")
    lo = np.searchsorted(err_ts, ts - np.timedelta64(24, "h"), side="right")
    return (hi - lo).astype(float)


def _hours_since(ts: np.ndarray, maint_ts: np.ndarray) -> np.ndarray:
    """Hours since the last replacement strictly before t (capped)."""
    if len(maint_ts) == 0:
        return np.full(len(ts), MAX_HOURS_SINCE)
    maint_ts = np.sort(maint_ts)
    idx = np.searchsorted(maint_ts, ts, side="left") - 1  # strictly before t
    res = np.full(len(ts), MAX_HOURS_SINCE)
    ok = idx >= 0
    res[ok] = (ts[ok] - maint_ts[idx[ok]]) / np.timedelta64(1, "h")
    return np.minimum(res, MAX_HOURS_SINCE)


def build_features(
    telemetry: pd.DataFrame,
    errors: pd.DataFrame,
    maintenance: pd.DataFrame,
    machines: pd.DataFrame,
) -> pd.DataFrame:
    """Return one feature row per telemetry row.

    Inputs use the Azure column names:
      telemetry: datetime, machineID, volt, rotate, pressure, vibration
      errors: datetime, machineID, errorID
      maintenance: datetime, machineID, comp
      machines: machineID, model, age
    Output columns: datetime, machineID, history_hours, low_history + feature_columns().
    """
    tel = telemetry.sort_values(["machineID", "datetime"]).reset_index(drop=True)
    parts = []
    err_by_m = {k: g for k, g in errors.groupby("machineID")} if len(errors) else {}
    mnt_by_m = {k: g for k, g in maintenance.groupby("machineID")} if len(maintenance) else {}
    mach = machines.set_index("machineID")
    median_age = float(machines["age"].median()) if len(machines) else 10.0

    for mid, g in tel.groupby("machineID", sort=False):
        f = _sensor_features(g)
        ts = g["datetime"].to_numpy(dtype="datetime64[ns]")
        e = err_by_m.get(mid)
        total = np.zeros(len(g))
        for code in ERROR_CODES:
            ets = (
                e.loc[e["errorID"] == code, "datetime"].to_numpy(dtype="datetime64[ns]")
                if e is not None
                else np.array([], dtype="datetime64[ns]")
            )
            f[f"{code}_count_24h"] = _error_counts(ts, ets)
            total += f[f"{code}_count_24h"].to_numpy()
        f["errors_total_24h"] = total
        mt = mnt_by_m.get(mid)
        for c in COMPONENTS:
            mts = (
                mt.loc[mt["comp"] == c, "datetime"].to_numpy(dtype="datetime64[ns]")
                if mt is not None
                else np.array([], dtype="datetime64[ns]")
            )
            f[f"hours_since_{c}_replaced"] = _hours_since(ts, mts)
        if mid in mach.index:
            age, model = float(mach.at[mid, "age"]), str(mach.at[mid, "model"])
        else:
            age, model = median_age, "unknown"
        f["age"] = age
        for m in MODELS:
            f[f"model_{m}"] = 1.0 if model == m else 0.0
        for s_ in SENSORS:  # the newest raw reading, for the latest-reading guardrail (not a model input)
            f[f"{s_}_last"] = g[s_].to_numpy(dtype=float)
        f.insert(0, "machineID", mid)
        f.insert(0, "datetime", g["datetime"].to_numpy())
        parts.append(f)

    out = pd.concat(parts, ignore_index=True)
    out["low_history"] = out["history_hours"] < 24
    return out[["datetime", "machineID", "history_hours", "low_history"] + feature_columns() + LAST_COLUMNS]
