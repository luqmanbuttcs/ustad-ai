"""Manual PDFs -> page-level chunks -> chunks.json (text, for BM25) + embeddings.npy (vectors).

Run from backend/:  python -m app.rag.ingest
Chunks never cross a page, so every answer can cite an exact page number.
"""

from __future__ import annotations

import json
import logging
import re
from collections import Counter
from pathlib import Path

import pymupdf as fitz

from app.config import BACKEND_DIR

log = logging.getLogger(__name__)
MANUALS_DIR = BACKEND_DIR / "data" / "manuals"
RAG_DIR = BACKEND_DIR / "artifacts" / "rag"
EMBEDDINGS = "embeddings.npy"
CHUNK_CHARS = 900
OVERLAP = 150

# Many vendor manuals are bundled in English + Portuguese + Spanish. Index English pages only,
# otherwise foreign-language pages crowd the search results.
_EN = {"the", "and", "of", "to", "is", "be", "with", "for", "must", "should", "this", "that", "are", "or"}
_OTHER = {
    "de", "la", "el", "los", "las", "del", "que", "do", "da", "dos", "das",
    "não", "deve", "para", "com", "en", "por", "um", "una", "y", "o", "se",
}  # fmt: skip


def is_english(text: str) -> bool:
    words = re.findall(r"[a-záéíóúãõçñê]+", text.lower())
    if len(words) < 25:
        return True  # tables, figures, short pages: keep
    en = sum(w in _EN for w in words)
    other = sum(w in _OTHER for w in words)
    return en >= other


def manual_meta(pdf: Path) -> dict:
    """Title, kind (motor | pump | compressor) and pages to skip, from the optional manuals.json, else the file name.

    skip_pages is an inclusive [first, last] range, e.g. a table of contents that would match every query.
    """
    cfg_file = MANUALS_DIR / "manuals.json"
    cfg = json.loads(cfg_file.read_text(encoding="utf-8")) if cfg_file.exists() else {}
    if pdf.name in cfg:
        c = cfg[pdf.name]
        return {"title": c.get("title", pdf.stem), "kind": c.get("kind", "general"), "skip": c.get("skip_pages")}
    name = pdf.stem.lower()
    kind = (
        "pump" if "pump" in name or "etanorm" in name
        else "motor" if "motor" in name or "w22" in name
        else "compressor" if "compressor" in name
        else "general"
    )  # fmt: skip
    return {"title": pdf.stem.replace("_", " ").replace("-", " "), "kind": kind, "skip": None}


def _clean_pages(pages: list[str]) -> list[str]:
    """Drop header/footer lines that repeat on more than half of the pages."""
    counts = Counter(line.strip() for p in pages for line in set(p.splitlines()) if line.strip())
    limit = max(3, len(pages) // 2)
    repeated = {line for line, n in counts.items() if n > limit and len(line) < 80}
    out = []
    for p in pages:
        lines = [ln for ln in p.splitlines() if ln.strip() and ln.strip() not in repeated]
        text = re.sub(r"[ \t]+", " ", "\n".join(lines))
        out.append(re.sub(r"\n{3,}", "\n\n", text).strip())
    return out


def _chunk(text: str) -> list[str]:
    if len(text) <= CHUNK_CHARS:
        return [text] if len(text) > 40 else []
    chunks, start = [], 0
    while start < len(text):
        end = min(len(text), start + CHUNK_CHARS)
        if end < len(text):  # prefer to cut at a line break or sentence end
            cut = max(text.rfind("\n", start + CHUNK_CHARS // 2, end), text.rfind(". ", start + CHUNK_CHARS // 2, end))
            end = cut + 1 if cut > 0 else end
        piece = text[start:end].strip()
        if len(piece) > 40:
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(end - OVERLAP, start + 1)
    return chunks


def extract_chunks(pdf: Path) -> list[dict]:
    meta = manual_meta(pdf)
    with fitz.open(pdf) as doc:
        raw = [page.get_text("text") for page in doc]
        labels = [page.get_label() or "" for page in doc]
    pages = _clean_pages(raw)
    chunks = []
    skipped = 0
    first, last = meta["skip"] or (0, 0)
    for i, text in enumerate(pages):
        if first <= i + 1 <= last:
            continue
        if not is_english(text):
            skipped += 1
            continue
        for j, piece in enumerate(_chunk(text)):
            chunks.append(
                {
                    "id": f"{pdf.stem}-p{i + 1}-c{j}",
                    "manual": meta["title"],
                    "kind": meta["kind"],
                    "file": pdf.name,
                    "page": i + 1,  # PDF page number (what a PDF viewer shows)
                    "printed_page": labels[i],
                    "text": piece,
                }
            )
    if skipped:
        log.info("%s: skipped %d non-English pages", pdf.name, skipped)
    if not chunks:
        log.warning("%s: no text found (scanned PDF?). Use a text-based manual.", pdf.name)
    return chunks


def build_index(manuals_dir: Path = MANUALS_DIR, out_dir: Path = RAG_DIR) -> int:
    import numpy as np

    from app.rag.embedder import get_embedder

    pdfs = sorted(manuals_dir.glob("*.pdf"))
    chunks = [c for pdf in pdfs for c in extract_chunks(pdf)]
    vectors = get_embedder().embed([c["text"] for c in chunks])
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
    np.save(out_dir / EMBEDDINGS, vectors)
    old = out_dir / "chroma"  # from earlier versions
    if old.exists():
        import shutil

        shutil.rmtree(old, ignore_errors=True)
    log.info("indexed %d chunks from %d manual(s): %s", len(chunks), len(pdfs), [p.name for p in pdfs])
    return len(chunks)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    n = build_index()
    print(f"Indexed {n} chunks into {RAG_DIR}")
