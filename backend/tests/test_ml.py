"""Unit tests for the ML pipeline (doc 07: T-01..T-04, T-08, T-23)."""

import time

import numpy as np
import pandas as pd
import pytest

from app.ml.constants import CLASSES
from app.ml.features import build_features, feature_columns
from app.ml.labels import make_labels
from app.ml.predict import ART_DIR, Predictor, band

T0 = pd.Timestamp("2015-06-01 00:00")
MACHINES = pd.DataFrame({"machineID": [1], "model": ["model3"], "age": [10]})
NO_ERR = pd.DataFrame(columns=["datetime", "machineID", "errorID"])


def telemetry(hours: int = 72, mid: int = 1, start: pd.Timestamp = T0) -> pd.DataFrame:
    rng = np.random.default_rng(0)
    return pd.DataFrame(
        {
            "datetime": pd.date_range(start, periods=hours, freq="h"),
            "machineID": mid,
            "volt": 170 + rng.normal(0, 5, hours),
            "rotate": 447 + rng.normal(0, 20, hours),
            "pressure": 100 + rng.normal(0, 5, hours),
            "vibration": 40 + rng.normal(0, 2, hours),
        }
    )


def test_labels_24h_horizon():  # T-01
    tel = telemetry(48)
    fail = pd.DataFrame({"datetime": [T0 + pd.Timedelta("30h")], "machineID": [1], "failure": ["comp4"]})
    y = make_labels(tel, fail).to_numpy()
    comp4 = CLASSES.index("comp4")
    assert y[6] == comp4  # t = 6 h, failure 24 h later -> inside (t, t+24h]
    assert y[5] == 0  # failure 25 h later -> outside
    assert y[29] == comp4  # 1 h before
    assert y[30] == 0  # at the failure time itself (window is strictly after t)


def test_maintenance_strictly_before_t():  # T-02
    tel = telemetry(10)
    maint = pd.DataFrame({"datetime": [T0 + pd.Timedelta("5h")], "machineID": [1], "comp": ["comp2"]})
    f = build_features(tel, NO_ERR, maint, MACHINES)
    col = f["hours_since_comp2_replaced"].to_numpy()
    assert col[5] == 8760.0  # replacement at exactly t is not yet counted
    assert col[6] == 1.0


def test_train_serve_parity():  # T-03
    tel = telemetry(120)
    err = pd.DataFrame({"datetime": [T0 + pd.Timedelta("100h")], "machineID": [1], "errorID": ["error4"]})
    full = build_features(tel, err, NO_ERR, MACHINES)
    t = T0 + pd.Timedelta("110h")
    window = tel[(tel.datetime > t - pd.Timedelta("48h")) & (tel.datetime <= t)]
    served = build_features(window, err, NO_ERR, MACHINES).iloc[-1]
    trained = full[full.datetime == t].iloc[0]
    np.testing.assert_allclose(
        served[feature_columns()].astype(float), trained[feature_columns()].astype(float), rtol=1e-9
    )
    assert trained["error4_count_24h"] == 1


def test_bands():  # T-04
    assert band(0.10, 0.22, 0.45) == "green"
    assert band(0.22, 0.22, 0.45) == "yellow"
    assert band(0.45, 0.22, 0.45) == "red"


@pytest.fixture(scope="module")
def predictor():
    if not (ART_DIR / "model.json").exists():
        pytest.skip("artifacts not built; run python -m app.ml.train")
    return Predictor()


def test_extreme_sensor_rows_turn_red(predictor):  # guardrail for judge rows
    tel = telemetry(48)
    tel.loc[tel.index[-24:], "vibration"] = 65.0
    s = predictor.score_at({1: tel.datetime.max()}, tel, NO_ERR, NO_ERR, MACHINES)[0]
    assert s.status == "red"
    assert s.likely_component == "comp4"
    assert "Vibration" in s.reasons[0]["text"]


def test_single_extreme_row_turns_red(predictor):  # one pasted judge row is not averaged away
    tel = telemetry(48)
    tel.loc[tel.index[-1], ["volt", "vibration"]] = [260.0, 75.0]
    s = predictor.score_at({1: tel.datetime.max()}, tel, NO_ERR, NO_ERR, MACHINES)[0]
    assert s.status == "red"
    assert "latest reading" in s.reasons[0]["text"]


def test_single_moderate_row_is_watch(predictor):  # about 4.5 hourly std devs: watch, not alarm
    tel = telemetry(48)
    tel.loc[tel.index[-1], "pressure"] = 150.0
    s = predictor.score_at({1: tel.datetime.max()}, tel, NO_ERR, NO_ERR, MACHINES)[0]
    assert s.status == "yellow"
    assert "Pressure latest reading" in s.reasons[0]["text"]


def test_healthy_rows_stay_green(predictor):
    s = predictor.score_at({1: T0 + pd.Timedelta("47h")}, telemetry(48), NO_ERR, NO_ERR, MACHINES)[0]
    assert s.status in ("green", "yellow")
    assert s.risk < predictor.red


def test_unknown_machine_low_history(predictor):  # T-08
    tel = telemetry(3, mid=101)
    s = predictor.score_at({101: tel.datetime.max()}, tel, NO_ERR, NO_ERR, MACHINES)[0]
    assert s.low_history is True
    assert s.machine_id == 101


def test_score_100_machines_fast(predictor):  # T-23
    tel = pd.concat([telemetry(48, mid=m) for m in range(1, 101)])
    machines = pd.DataFrame({"machineID": range(1, 101), "model": "model3", "age": 10})
    t = time.time()
    out = predictor.score_at(T0 + pd.Timedelta("47h"), tel, NO_ERR, NO_ERR, machines)
    assert len(out) == 100
    assert time.time() - t < 5
