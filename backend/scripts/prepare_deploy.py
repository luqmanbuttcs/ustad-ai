"""Build-time setup for the deployed image: index the manuals and seed the database.

Run from backend/:  python -m scripts.prepare_deploy
Seeding here (not at start-up) makes cold starts on small free servers fast.
"""

from __future__ import annotations

import logging

from app.rag.embedder import ensure_model
from app.rag.ingest import MANUALS_DIR, build_index

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("prepare")


def main() -> None:
    if not ensure_model():
        raise SystemExit("Embedding model missing in backend/models/minilm-int8")
    pdfs = sorted(MANUALS_DIR.glob("*.pdf"))
    if not pdfs:
        raise SystemExit(f"No manual PDFs in {MANUALS_DIR}: the assistant would have nothing to cite.")
    n = build_index()
    log.info("indexed %d chunks from %d manuals", n, len(pdfs))

    from app.db.models import Base
    from app.db.seed import needs_seed, reset_and_seed
    from app.db.session import SessionLocal, engine
    from app.main import initial_scoring

    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if needs_seed(db):
            reset_and_seed(db)
            initial_scoring(db)
    log.info("database seeded")


if __name__ == "__main__":
    main()
