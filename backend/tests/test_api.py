"""Integration tests for the API (doc 07: T-05..T-08, T-22). Uses a temporary SQLite file."""

import os
import tempfile

import pytest

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["ADMIN_TOKEN"] = "test-token"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["model_loaded"] is True


def test_machines_list(client):  # T-05
    ms = client.get("/api/machines").json()
    assert len(ms) == 100
    assert {"status", "risk", "display_name"} <= ms[0].keys()
    assert ms[0]["status"] in ("red", "yellow")  # sorted: worst first


def test_machine_detail_and_series(client):
    d = client.get("/api/machines/55").json()
    assert d["display_name"] == "M-055"
    assert "vibration" in d["normal_ranges"]
    assert len(client.get("/api/machines/55/telemetry?hours=24").json()) == 24
    assert client.get("/api/machines/999").json()["error"]["code"] == "NOT_FOUND"


def test_judge_rows_raise_risk(client):  # T-06
    before = client.get("/api/machines/10").json()["risk"]
    rows = [
        {
            "datetime": f"2015-12-01T{h:02d}:00:00",
            "machineID": 10,
            "volt": 170,
            "rotate": 450,
            "pressure": 100,
            "vibration": 70,
        }
        for h in range(1, 7)
    ]
    r = client.post("/api/telemetry", json={"rows": rows}).json()
    assert r["accepted"] == 6
    res = r["results"][0]
    assert res["risk"] > before
    assert res["status"] == "red"
    assert res["likely_component"] == "comp4"


def test_csv_messy_upload(client):  # T-07, T-08
    csv = (
        b"DateTime,machine_id,volt,rotate,pressure,vibration\n"
        b"2015-12-02 07:00,150,170,,100,40\n"
        b"not-a-date,1,1,1,1,1\n"
        b"2015-12-02 08:00,150,999,450,100,40\n"
    )
    r = client.post("/api/telemetry/upload", files={"file": ("rows.csv", csv, "text/csv")}).json()
    assert r["accepted"] == 2
    assert r["rejected"][0]["row"] == 1
    assert {f["action"] for f in r["fixed"]} == {"imputed_median", "clipped_to_0-400"}
    assert r["results"][0]["low_history"] is True


def test_upload_rejects(client):  # T-22
    assert client.post("/api/telemetry/upload", files={"file": ("x.txt", b"a", "text/plain")}).status_code == 422
    assert client.post("/api/telemetry/upload", files={"file": ("x.csv", b"a,b\n1,2", "text/csv")}).status_code == 422


def test_simulator_advance(client):
    s0 = client.get("/api/simulator").json()["sim_now"]
    r = client.post("/api/simulator/advance", json={"hours": 24}).json()
    assert r["sim_now"] > s0
    assert any(c["machine_id"] == 3 and c["current"] == "red" for c in r["changed"])  # comp2 fails 2015-12-03
    assert len(client.get("/api/machines/3/risk-history").json()) >= 24


def test_reset_needs_token(client):
    assert client.post("/api/simulator/reset").status_code == 403
    r = client.post("/api/simulator/reset", headers={"X-Admin-Token": "test-token"})
    assert r.status_code == 200
    assert r.json()["sim_now"].startswith("2015-12-01T06")
