"""Build-time setup for the deployed image: fetch the embedding model if needed, then index the manuals.

Run from backend/:  python -m scripts.prepare_deploy
"""

from __future__ import annotations

import logging

from app.rag.ingest import LOCAL_MODEL_DIR, MANUALS_DIR, build_index, use_local_embedding_model

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("prepare")


def main() -> None:
    if not use_local_embedding_model():
        from chromadb.utils.embedding_functions.onnx_mini_lm_l6_v2 import ONNXMiniLM_L6_V2

        log.info("downloading embedding model into %s", LOCAL_MODEL_DIR)
        ONNXMiniLM_L6_V2.DOWNLOAD_PATH = LOCAL_MODEL_DIR
        ONNXMiniLM_L6_V2()(["warm up"])
    pdfs = sorted(MANUALS_DIR.glob("*.pdf"))
    if not pdfs:
        raise SystemExit(f"No manual PDFs in {MANUALS_DIR}: the assistant would have nothing to cite.")
    n = build_index()
    log.info("ready: %d chunks from %d manuals", n, len(pdfs))


if __name__ == "__main__":
    main()
