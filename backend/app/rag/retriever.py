"""Hybrid manual search: MiniLM vectors (numpy cosine) + BM25 keywords, fused with Reciprocal Rank Fusion."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path

import numpy as np
from rank_bm25 import BM25Okapi

from app.rag.ingest import EMBEDDINGS, RAG_DIR

log = logging.getLogger(__name__)
RRF_K = 60
MIN_VECTOR_SIM = 0.30  # below this, and with no keyword hit, we say "not in the manual"
_TOKEN = re.compile(r"[a-z0-9]+")
_STOP = set("the a an and or of to in on for is are be with this that it as at by from if not no do does".split())


def tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN.findall(text.lower()) if t not in _STOP and len(t) > 1]


class Retriever:
    def __init__(self, rag_dir: Path = RAG_DIR):
        self.chunks: list[dict] = json.loads((rag_dir / "chunks.json").read_text(encoding="utf-8"))
        self.by_id = {c["id"]: c for c in self.chunks}
        self.bm25 = BM25Okapi([tokenize(c["text"]) for c in self.chunks]) if self.chunks else None
        vec_file = rag_dir / EMBEDDINGS
        self.vectors = np.load(vec_file) if vec_file.exists() else None
        if self.vectors is not None and len(self.vectors) != len(self.chunks):
            log.warning("embeddings.npy does not match chunks.json; re-run python -m app.rag.ingest")
            self.vectors = None
        self.manuals = sorted({(c["manual"], c["kind"]) for c in self.chunks})

    def search(self, query: str, k: int = 4, kind: str | None = None) -> tuple[list[dict], bool]:
        """Return (top-k citations, found). Each citation: manual, page, snippet, score, id."""
        if not self.chunks:
            return [], False
        where = {"kind": kind} if kind and any(kd == kind for _, kd in self.manuals) else None
        try:
            if self.vectors is None:
                raise RuntimeError("no embeddings")
            from app.rag.embedder import get_embedder

            sims = self.vectors @ get_embedder().embed([query])[0]
            if where:
                sims = np.where([c["kind"] == kind for c in self.chunks], sims, -1.0)
            idx = np.argsort(-sims)[:20]
            vec_ids = [self.chunks[i]["id"] for i in idx if sims[i] > -1.0]
            vec_sims = [float(sims[i]) for i in idx if sims[i] > -1.0]
        except Exception as exc:  # embedder missing/offline: keyword search still answers
            log.warning("vector search unavailable (%s); using keyword search only", exc)
            vec_ids, vec_sims = [], []

        toks = tokenize(query)
        scores = self.bm25.get_scores(toks) if toks else []
        order = sorted(range(len(self.chunks)), key=lambda i: -scores[i])[:20] if toks else []
        bm_ids = [
            self.chunks[i]["id"] for i in order if scores[i] > 0 and (not where or self.chunks[i]["kind"] == kind)
        ]

        fused: dict[str, float] = {}
        for rank, cid in enumerate(vec_ids):
            fused[cid] = fused.get(cid, 0) + 1 / (RRF_K + rank + 1)
        for rank, cid in enumerate(bm_ids):
            fused[cid] = fused.get(cid, 0) + 1 / (RRF_K + rank + 1)
        # One hit per page: several chunks of the same page would waste the k slots.
        top, seen_pages = [], set()
        for cid in sorted(fused, key=lambda c: -fused[c]):
            key = (self.by_id[cid]["manual"], self.by_id[cid]["page"])
            if key not in seen_pages:
                seen_pages.add(key)
                top.append(cid)
            if len(top) == k:
                break

        best_sim = max(vec_sims) if vec_sims else 0.0
        found = best_sim >= MIN_VECTOR_SIM or bool(bm_ids and scores[order[0]] > 3.0)
        sim_of = dict(zip(vec_ids, vec_sims, strict=True))
        out = []
        for cid in top:
            c = self.by_id[cid]
            out.append(
                {
                    "id": cid,
                    "manual": c["manual"],
                    "page": c["page"],
                    "printed_page": c.get("printed_page") or None,
                    "snippet": c["text"][:600],
                    "text": c["text"],
                    "score": round(float(sim_of.get(cid, 0.0)), 3),
                }
            )
        return out, found


_retriever: Retriever | None = None
_tried = False


def get_retriever() -> Retriever | None:
    """Loaded once; None if no index has been built yet (run python -m app.rag.ingest)."""
    global _retriever, _tried
    if not _tried:
        _tried = True
        try:
            if (RAG_DIR / "chunks.json").exists():
                _retriever = Retriever()
                log.info("RAG loaded: %d chunks, manuals=%s", len(_retriever.chunks), _retriever.manuals)
            else:
                log.warning("No manual index found. Run: python -m app.rag.ingest")
        except Exception:
            log.exception("Could not load the manual index")
    return _retriever


def reset_retriever() -> None:
    global _retriever, _tried
    _retriever, _tried = None, False


def set_retriever(r: Retriever | None) -> None:
    """Tests inject a retriever built from fixture manuals."""
    global _retriever, _tried
    _retriever, _tried = r, True
