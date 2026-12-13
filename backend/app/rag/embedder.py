"""all-MiniLM-L6-v2 sentence embeddings with onnxruntime + tokenizers (no torch, no vector DB).

Same model and maths as Chroma's default embedder (mean pooling + L2 norm), but light enough for a
512 MB free server: int8-quantized weights (23 MB, committed in backend/models/minilm-int8), memory
arena off, one thread, and padding only to the longest text in a batch.
"""

from __future__ import annotations

import logging
from functools import cached_property
from pathlib import Path

import numpy as np

from app.config import BACKEND_DIR

log = logging.getLogger(__name__)
MODEL_DIR = BACKEND_DIR / "models" / "minilm-int8"
MAX_TOKENS = 256
DIM = 384


def ensure_model(model_dir: Path = MODEL_DIR) -> bool:
    return (model_dir / "model.onnx").exists() and (model_dir / "tokenizer.json").exists()


class Embedder:
    def __init__(self, model_dir: Path = MODEL_DIR):
        self.model_dir = model_dir
        if not ensure_model(model_dir):
            raise FileNotFoundError(f"Embedding model missing in {model_dir}. Run: python -m scripts.prepare_deploy")

    @cached_property
    def tokenizer(self):
        from tokenizers import Tokenizer

        tok = Tokenizer.from_file(str(self.model_dir / "tokenizer.json"))
        tok.enable_truncation(max_length=MAX_TOKENS)
        tok.enable_padding(pad_id=0, pad_token="[PAD]")
        return tok

    @cached_property
    def session(self):
        import onnxruntime as ort

        so = ort.SessionOptions()
        so.log_severity_level = 3
        so.enable_cpu_mem_arena = False
        so.intra_op_num_threads = 1
        so.inter_op_num_threads = 1
        return ort.InferenceSession(
            str(self.model_dir / "model.onnx"), sess_options=so, providers=["CPUExecutionProvider"]
        )

    def embed(self, texts: list[str], batch_size: int = 16) -> np.ndarray:
        if not texts:
            return np.zeros((0, DIM), dtype=np.float32)
        out = []
        for i in range(0, len(texts), batch_size):
            enc = self.tokenizer.encode_batch(texts[i : i + batch_size])
            ids = np.array([e.ids for e in enc], dtype=np.int64)
            mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
            hidden = self.session.run(
                None, {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
            )[0]
            m = mask[..., None].astype(np.float32)
            vec = (hidden * m).sum(1) / np.clip(m.sum(1), 1e-9, None)
            vec /= np.clip(np.linalg.norm(vec, axis=1, keepdims=True), 1e-12, None)
            out.append(vec.astype(np.float32))
        return np.concatenate(out)


_embedder: Embedder | None = None


def get_embedder() -> Embedder:
    global _embedder
    if _embedder is None:
        _embedder = Embedder()
    return _embedder
