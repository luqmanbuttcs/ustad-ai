"""Manual search accuracy on hand-labelled questions: is a correct page among the top-k results?

Run from backend/:  python -m scripts.eval_rag
"""

from __future__ import annotations

import json

from app.config import BACKEND_DIR
from app.rag.retriever import get_retriever

K = 4


def main() -> None:
    gold = json.loads((BACKEND_DIR / "data" / "eval" / "golden_questions.json").read_text(encoding="utf-8"))
    r = get_retriever()
    if r is None:
        raise SystemExit("No index: run python -m app.rag.ingest first")
    hit1 = hitk = 0
    for g in gold:
        hits, _ = r.search(g["q"], k=K)
        got = [(h["manual"].split()[0], h["page"]) for h in hits]
        ok = [(m == g["manual"] and p in g["pages"]) for m, p in got]
        hit1 += bool(ok and ok[0])
        hitk += any(ok)
        print(f"{'OK ' if any(ok) else 'MISS'} {g['q'][:55]:55} expected {g['manual']} {g['pages']} got {got}")
    n = len(gold)
    print(f"\nTop-1 page accuracy: {hit1}/{n} = {hit1 / n:.0%}")
    print(f"Top-{K} page accuracy: {hitk}/{n} = {hitk / n:.0%}")


if __name__ == "__main__":
    main()
