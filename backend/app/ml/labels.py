"""Labels: which component (if any) fails in the next 24 hours."""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.ml.constants import CLASSES, HORIZON_HOURS

# When two components fail at the same timestamp, keep the more common one.
_TIE_PRIORITY = {"comp2": 0, "comp1": 1, "comp4": 2, "comp3": 3}


def make_labels(frame: pd.DataFrame, failures: pd.DataFrame) -> pd.Series:
    """Class index (0 = none, 1..4 = comp1..comp4) for each (datetime, machineID) row.

    A row at time t is labelled comp_k if comp_k fails in (t, t + 24 h].
    """
    f = failures.copy()
    f["prio"] = f["failure"].map(_TIE_PRIORITY)
    f = f.sort_values(["machineID", "datetime", "prio"]).drop_duplicates(["machineID", "datetime"])
    y = np.zeros(len(frame), dtype=int)
    horizon = np.timedelta64(HORIZON_HOURS, "h")
    fail_by_m = {k: g for k, g in f.groupby("machineID")}
    for mid, idx in frame.groupby("machineID").indices.items():
        g = fail_by_m.get(mid)
        if g is None:
            continue
        ft = g["datetime"].to_numpy(dtype="datetime64[ns]")
        fc = g["failure"].to_numpy()
        ts = frame["datetime"].to_numpy(dtype="datetime64[ns]")[idx]
        nxt = np.searchsorted(ft, ts, side="right")  # first failure strictly after t
        has = nxt < len(ft)
        within = np.zeros(len(ts), dtype=bool)
        within[has] = (ft[nxt[has]] - ts[has]) <= horizon
        lab = np.zeros(len(ts), dtype=int)
        lab[within] = [CLASSES.index(c) for c in fc[nxt[within]]]
        y[idx] = lab
    return pd.Series(y, index=frame.index, name="label")
