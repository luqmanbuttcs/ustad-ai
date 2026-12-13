all-MiniLM-L6-v2 sentence embeddings (Apache-2.0, sentence-transformers), ONNX export as used by Chroma,
dynamically quantized to int8 with onnxruntime.quantization.quantize_dynamic (QInt8 weights).
23 MB instead of 90 MB, so the app fits a 512 MB server. Used by app/rag/embedder.py.
