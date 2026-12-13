"""Assistant tests with fixture manuals and a fake LLM (doc 07: T-09..T-12)."""

import os
import tempfile
from pathlib import Path

import pytest

_tmp = tempfile.mkdtemp()
os.environ.setdefault("DATABASE_URL", f"sqlite:///{_tmp}/test.db")

from fastapi.testclient import TestClient  # noqa: E402

from app.agent.language import detect_language  # noqa: E402
from app.agent.llm import LLMResult, LLMUnavailable, set_llm  # noqa: E402
from app.main import app  # noqa: E402
from app.rag.ingest import build_index  # noqa: E402
from app.rag.retriever import Retriever, set_retriever  # noqa: E402

FIX = Path(__file__).parent / "fixtures"


class FakeLLM:
    def __init__(self, composer: dict | None = None, fail: bool = False):
        self.composer = composer
        self.fail = fail
        self.calls = 0

    def json_chat(self, system, user, temperature=0.2):
        self.calls += 1
        if self.fail:
            raise LLMUnavailable("down")
        if "english_query" in system:  # planner
            return LLMResult(
                {"english_query": "motor overheating cause remedy", "manual_kind": "motor", "intent": "troubleshoot"},
                "groq",
                "fake",
                1,
            )
        return LLMResult(self.composer, "groq", "fake", 1)


@pytest.fixture(scope="module")
def client():
    out = Path(tempfile.mkdtemp())
    assert build_index(FIX, out) > 0
    set_retriever(Retriever(out))
    with TestClient(app) as c:
        yield c
    set_llm(None)


@pytest.mark.parametrize(
    "text,lang",
    [
        ("Motor is overheating, what should I check?", "en"),
        ("motor bohat garam ho rahi hai aur awaaz aa rahi hai", "roman_ur"),
        ("pump se pani leak ho raha hai", "roman_ur"),
        ("موٹر بہت گرم ہو رہی ہے", "ur"),
        ("Bearing noise on machine 4", "en"),
    ],
)
def test_detect_language(text, lang):  # T-12
    assert detect_language(text) == lang


def test_retrieval_finds_right_page(client):
    from app.agent.tools import search_manual

    hits, found = search_manual("bearing noise high vibration grease")
    assert found
    assert hits[0]["page"] == 3 and "motor" in hits[0]["manual"].lower()


def test_chat_cites_only_retrieved_pages(client):  # T-09
    set_llm(
        FakeLLM(
            {
                "answer": "Check ventilation.",
                "steps": ["Clean the fan cover"],
                "safety_warning": "LOTO first",
                "cited_pages": [{"manual": "x", "page": 2}, {"manual": "x", "page": 99}],
                "found": True,
            }
        )
    )
    r = client.post("/api/chat", json={"message": "motor bohat garam ho rahi hai", "machine_id": 3}).json()
    assert r["language"] == "roman_ur"
    pages = [c["page"] for c in r["citations"]]
    assert 2 in pages and 99 not in pages
    assert r["provider"] == "groq"
    assert r["suggested_work_order"]["machine_id"] == 3
    assert r["steps"] == ["Clean the fan cover"]


def test_llm_down_gives_retrieval_only_answer(client):  # T-11
    set_llm(FakeLLM(fail=True))
    r = client.post("/api/chat", json={"message": "mechanical seal leakage on the pump"}).json()
    assert r["provider"] == "fallback"
    assert r["found"] is True
    assert any(c["page"] == 2 for c in r["citations"])


def test_not_in_manual(client):  # T-10
    set_llm(FakeLLM(fail=True))
    r = client.post("/api/chat", json={"message": "what is the price of cotton in Faisalabad today"}).json()
    assert r["citations"] == []
    assert r["found"] is False


def test_history_for_machine(client):  # T-14
    from app.agent.tools import search_history
    from app.db.session import SessionLocal
    from app.services.sim_clock import get_now

    with SessionLocal() as db:
        h = search_history(db, get_now(db), machine_id=3, component="comp2")
        now = get_now(db)
    assert h["fleet"]["failures"] > 0
    assert all(r["date"] <= now.isoformat() for r in h["refs"])


def test_is_english_filters_bundled_translations():
    from app.rag.ingest import is_english

    en = "Check the bearing temperature and the lubrication interval. The motor must be stopped first. " * 3
    es = "Verifique la temperatura de los rodamientos y el intervalo de lubricación del motor. " * 4
    pt = "Verifique a temperatura dos rolamentos e o intervalo de lubrificação do motor. " * 4
    assert is_english(en)
    assert not is_english(es)
    assert not is_english(pt)


class FakeVisionLLM(FakeLLM):
    def __init__(self, vision: dict, composer: dict):
        super().__init__(composer)
        self.vision = vision
        self.seen_image = None

    def json_vision(self, system, text, image_data_url):
        self.seen_image = image_data_url
        return LLMResult(self.vision, "groq", "fake-vision", 1)


PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082"
)


def test_photo_diagnosis_answers_with_citations(client):
    fake = FakeVisionLLM(
        {
            "is_equipment": True,
            "what_i_see": "An electric motor with heavy dust on the fan cover.",
            "equipment": "electric motor",
            "nameplate": {},
            "issues": ["fan cover blocked with dust"],
            "component_guess": "comp1",
            "manual_kind": "motor",
            "english_query": "motor overheating ventilation fan cover cleaning",
            "confidence": "high",
        },
        {
            "answer": "Clean the fan cover.",
            "steps": ["Clean it"],
            "cited_pages": [{"manual": "x", "page": 2}],
            "found": True,
        },
    )
    set_llm(fake)
    r = client.post(
        "/api/vision/diagnose",
        files={"file": ("p.png", PNG, "image/png")},
        data={"note": "motor garam ho rahi hai", "machine_id": "3"},
    ).json()
    assert fake.seen_image.startswith("data:image/png;base64,")
    assert r["vision"]["equipment"] == "electric motor"
    assert r["answer"]["language"] == "roman_ur" and r["answer"]["citations"]


def test_photo_rejects_non_images_and_non_equipment(client):
    r = client.post("/api/vision/diagnose", files={"file": ("a.txt", b"hi", "text/plain")})
    assert r.status_code == 422 and r.json()["error"]["code"] == "BAD_IMAGE"
    set_llm(FakeVisionLLM({"is_equipment": False, "what_i_see": "A cat."}, {}))
    r = client.post("/api/vision/diagnose", files={"file": ("p.png", PNG, "image/png")})
    assert r.json()["error"]["code"] == "NOT_EQUIPMENT"
    set_llm(FakeLLM(fail=True))  # no json_vision at all
    r = client.post("/api/vision/diagnose", files={"file": ("p.png", PNG, "image/png")})
    assert r.status_code == 503
