"""Integration tests for the API (doc 07: T-05..T-08, T-22). Uses a temporary SQLite file."""

import os
import tempfile

import pytest

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["ADMIN_TOKEN"] = "test-token"
# never send real alerts or call real APIs from tests, whatever is in .env
for _k in ("RESEND_API_KEY", "CALLMEBOT_API_KEY", "GROQ_API_KEY", "GEMINI_API_KEY"):
    os.environ[_k] = ""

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


# ---- Level 3: work orders + alerts -------------------------------------------------------------


def test_red_at_start_has_work_order_without_email(client):
    wos = client.get("/api/work-orders?machine_id=55").json()
    auto = [w for w in wos if w["source"] == "auto_alert"]
    assert len(auto) == 1
    wo = auto[0]
    assert wo["priority"] == "P1" and wo["code"].startswith("WO-")
    assert wo["component"] == "comp1" and wo["steps"][0].startswith("Switch off")
    techs = {t["id"]: t for t in client.get("/api/technicians").json()}
    assert techs[wo["assignee_id"]]["skill"] == "electrical"
    m55 = client.get("/api/machines/55").json()
    assert m55["open_work_order"] == wo["code"]


def test_advance_creates_one_work_order_per_red_machine(client):
    client.post("/api/simulator/advance", json={"hours": 24})
    client.post("/api/simulator/advance", json={"hours": 6})
    wos = [w for w in client.get("/api/work-orders").json() if w["source"] == "auto_alert"]
    machines = [w["machine_id"] for w in wos if w["status"] != "done"]
    assert len(machines) == len(set(machines))  # never two open auto orders for one machine
    assert 3 in machines  # M-003 turns red ~24 h after start (comp2 failure on 12-03)
    alerts = client.get("/api/alerts").json()
    assert alerts["channels"] == {"email": False, "whatsapp": False, "log": True}
    assert any(a["machine_id"] == 3 and a["channel"] == "log" for a in alerts["items"])
    assert not any(a["machine_id"] == 55 for a in alerts["items"])  # start-up orders are silent


def test_work_order_lifecycle_and_kpis(client):
    wo = client.get("/api/work-orders?machine_id=55").json()[0]
    r = client.patch(f"/api/work-orders/{wo['id']}", json={"status": "in_progress"})
    assert r.status_code == 200 and r.json()["status"] == "in_progress"
    r = client.patch(f"/api/work-orders/{wo['id']}", json={"status": "done"})
    assert r.json()["closed_at"] is not None
    k = client.get("/api/work-orders/kpis").json()
    assert k["done"] >= 1 and k["pkr_saved_est"] > 0
    assert client.patch("/api/work-orders/99999", json={"status": "done"}).status_code == 404


def test_manual_work_order_and_duplicate(client):
    body = {"machine_id": 10, "component": "comp4", "problem": "Bearing noise reported by operator", "priority": "P2"}
    r = client.post("/api/work-orders", json=body)
    assert r.status_code == 201 and r.json()["source"] == "manual"
    assert client.post("/api/work-orders", json=body).status_code == 409
    assert client.post("/api/work-orders", json={**body, "machine_id": 999}).status_code == 404


def test_voice_without_key_is_clear_error(client):
    r = client.post("/api/voice/transcribe", files={"file": ("a.webm", b"1234", "audio/webm")})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "VOICE_UNAVAILABLE"


def test_team_know_how_loop(client):
    # seeded fixes from real dataset failures are searchable, in Roman Urdu too
    log = client.get("/api/knowledge").json()
    assert len(log) >= 6 and all(f["fix_notes"] for f in log)
    assert any(f["display_name"] == "M-016" for f in client.get("/api/knowledge?q=coupling spider").json())
    # a new auto work order quotes the latest proven fix for the same part
    wo = client.get("/api/work-orders?machine_id=55").json()[0]
    assert wo["steps"][-1].startswith("Team tip")
    # closing with notes adds to the log; history orders don't count in KPIs
    r = client.patch(
        f"/api/work-orders/{wo['id']}",
        json={"status": "done", "root_cause": "Terminal lug overheated", "fix_notes": "Lug badla, torque check kiya"},
    ).json()
    assert r["fix_notes"] == "Lug badla, torque check kiya"
    assert client.get("/api/knowledge?q=torque").json()[0]["code"] == wo["code"]
    k = client.get("/api/work-orders/kpis").json()
    assert k["done"] <= len([w for w in client.get("/api/work-orders").json() if w["source"] != "history"])


def test_history_tool_returns_team_fixes(client):
    from app.agent.tools import search_history
    from app.db.session import SessionLocal
    from app.services.sim_clock import get_now

    with SessionLocal() as db:
        h = search_history(db, get_now(db), 3, "comp2")
    assert h["fixes"] and h["fixes"][0]["component"] == "comp2"


def test_speak_returns_audio_or_clean_503(client, monkeypatch):
    from app.api import voice

    async def fake(text, language):
        return b"ID3fake-mp3"

    monkeypatch.setattr(voice, "synthesize", fake)
    r = client.post("/api/voice/speak", json={"text": "موٹر بند کریں", "language": "ur"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg"

    async def broken(text, language):
        raise OSError("blocked")

    monkeypatch.setattr(voice, "synthesize", broken)
    r = client.post("/api/voice/speak", json={"text": "test", "language": "en"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "TTS_UNAVAILABLE"
