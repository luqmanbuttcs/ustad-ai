"""Manual PDFs -> page-level chunks -> Chroma (vectors) + chunks.json (for BM25).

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
COLLECTION = "manuals"
# Local copy of Chroma's default embedding model (all-MiniLM-L6-v2, ONNX). If present, it is used
# instead of downloading from S3, which can time out on some networks. Not committed to git.
LOCAL_MODEL_DIR = BACKEND_DIR / "models" / "all-MiniLM-L6-v2"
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


def use_local_embedding_model(model_dir: Path = LOCAL_MODEL_DIR) -> bool:
    """Point Chroma's default embedder at backend/models if the model is there.

    model.onnx may arrive split into model.onnx.part1, part2, ... (to fit file-copy limits);
    the parts are joined on first use.
    """
    onnx = model_dir / "onnx"
    model = onnx / "model.onnx"
    parts = sorted(onnx.glob("model.onnx.part*"), key=lambda p: int(p.suffix.removeprefix(".part")))
    if not model.exists() and parts:
        with model.open("wb") as out:
            for part in parts:
                out.write(part.read_bytes())
        log.info("joined %d model parts into %s", len(parts), model)
    if not (model.exists() and (onnx / "tokenizer.json").exists()):
        return False
    from chromadb.utils.embedding_functions.onnx_mini_lm_l6_v2 import ONNXMiniLM_L6_V2

    ONNXMiniLM_L6_V2.DOWNLOAD_PATH = model_dir
    return True


def manual_meta(pdf: Path) -> dict:
    """Title + kind (motor | pump) from the optional manuals.json, else from the file name."""
    cfg_file = MANUALS_DIR / "manuals.json"
    cfg = json.loads(cfg_file.read_text(encoding="utf-8")) if cfg_file.exists() else {}
    if pdf.name in cfg:
        return {"title": cfg[pdf.name].get("title", pdf.stem), "kind": cfg[pdf.name].get("kind", "general")}
    name = pdf.stem.lower()
    kind = "pump" if "pump" in name or "etanorm" in name else "motor" if "motor" in name or "w22" in name else "general"
    return {"title": pdf.stem.replace("_", " ").replace("-", " "), "kind": kind}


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
    for i, text in enumerate(pages):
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
    import chromadb

    use_local_embedding_model()
    pdfs = sorted(manuals_dir.glob("*.pdf"))
    chunks = [c for pdf in pdfs for c in extract_chunks(pdf)]
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
    client = chromadb.PersistentClient(path=str(out_dir / "chroma"))
    try:
        client.delete_collection(COLLECTION)
    except Exception:
        pass
    col = client.create_collection(COLLECTION, metadata={"hnsw:space": "cosine"})
    for i in range(0, len(chunks), 200):
        batch = chunks[i : i + 200]
        col.add(
            ids=[c["id"] for c in batch],
            documents=[c["text"] for c in batch],
            metadatas=[{k: c[k] for k in ("manual", "kind", "file", "page")} for c in batch],
        )
    log.info("indexed %d chunks from %d manual(s): %s", len(chunks), len(pdfs), [p.name for p in pdfs])
    return len(chunks)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    n = build_index()
    print(f"Indexed {n} chunks into {RAG_DIR}")
