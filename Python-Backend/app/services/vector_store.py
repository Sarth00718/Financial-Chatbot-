"""Normalized FAISS flat indexes with atomic, pickle-free persistence."""

import json
import os
import re
from pathlib import Path
from threading import RLock
from typing import List
from uuid import uuid4

import faiss
import numpy as np
from langchain_core.documents import Document

from app.core.settings import settings


class IndexUnavailable(ValueError):
    pass


class LocalVectorStore:
    def __init__(self, root=None, model=None):
        self.root = Path(root or settings.VECTOR_STORE_PATH).resolve()
        self.model = model
        self.lock = RLock()

    def path(self, namespace: str) -> Path:
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", namespace):
            raise ValueError("Invalid namespace")
        path = self.root / (namespace + ".faiss")
        if path.is_symlink() or path.resolve().parent != self.root:
            raise ValueError("Invalid storage path")
        return path

    def encode(self, texts: list[str]) -> np.ndarray:
        with self.lock:
            if self.model is None:
                from sentence_transformers import SentenceTransformer

                self.model = SentenceTransformer(
                    settings.EMBEDDING_MODEL, device="cpu", trust_remote_code=False
                )
            vectors = np.ascontiguousarray(
                self.model.encode(
                    texts,
                    batch_size=32,
                    normalize_embeddings=True,
                    show_progress_bar=False,
                ),
                dtype="float32",
            )
        if (
            vectors.ndim != 2
            or len(vectors) != len(texts)
            or not np.isfinite(vectors).all()
            or not np.allclose(np.linalg.norm(vectors, axis=1), 1, atol=0.001)
        ):
            raise ValueError("Invalid embedding")
        return vectors

    def create_vector_store(
        self, documents: list[Document], namespace: str, on_index=None
    ):
        folder = self.path(namespace)
        if not documents or len(documents) > 10000:
            raise ValueError("Unsupported chunk count")
        rows = []
        for i, d in enumerate(documents):
            if d.metadata.get("vector_namespace") != namespace:
                raise ValueError("Wrong document namespace")
            rows.append(
                {"text": d.page_content, "meta": {**d.metadata, "chunk_id": str(i)}}
            )
        vectors = self.encode([r["text"] for r in rows])
        if on_index:
            on_index()
        index = faiss.IndexFlatIP(vectors.shape[1])
        index.add(vectors)
        # Persist the complete flat index as its matrix and JSON mapping in one file.
        meta = json.dumps(
            {"version": 1, "model": settings.EMBEDDING_MODEL, "rows": rows}
        ).encode()
        with self.lock:
            folder.mkdir(parents=True, exist_ok=True)
            temp = folder / (uuid4().hex + ".tmp")
            try:
                with temp.open("xb") as f:
                    np.savez(
                        f,
                        vectors=index.reconstruct_n(0, index.ntotal),
                        meta=np.frombuffer(meta, dtype=np.uint8),
                    )
                os.replace(temp, folder / "flat.npz")
            finally:
                temp.unlink(missing_ok=True)

    def search(
        self, query: str, namespaces: list[str], k: int | None = None
    ) -> list[Document]:
        if not namespaces:
            return []
        k = k or settings.TOP_K_RESULTS
        q = self.encode([" ".join(query.split())])
        hits = []
        for namespace in dict.fromkeys(namespaces):
            path = self.path(namespace) / "flat.npz"
            with self.lock:
                if path.is_symlink() or not path.is_file():
                    raise IndexUnavailable(
                        "Missing or legacy index. Reindex the original."
                    )
                try:
                    with np.load(path, allow_pickle=False) as data:
                        info = json.loads(data["meta"].tobytes())
                        vectors = data["vectors"]
                    rows = info["rows"]
                    if (
                        info["version"] != 1
                        or info["model"] != settings.EMBEDDING_MODEL
                        or vectors.shape != (len(rows), q.shape[1])
                        or vectors.dtype != np.float32
                        or not np.isfinite(vectors).all()
                    ):
                        raise IndexUnavailable("Incompatible index")
                    if any(
                        row["meta"]["vector_namespace"] != namespace
                        or row["meta"]["chunk_id"] != str(i)
                        for i, row in enumerate(rows)
                    ):
                        raise IndexUnavailable("Invalid mapping")
                except (OSError, ValueError, KeyError, TypeError) as exc:
                    raise IndexUnavailable("Reindex the original") from exc
            idx = faiss.IndexFlatIP(q.shape[1])
            idx.add(vectors)
            scores, ids = idx.search(q, min(k, len(rows)))
            seen = set()
            for score, i in zip(scores[0], ids[0]):
                row = rows[i]
                if score < settings.MIN_SIMILARITY or row["text"] in seen:
                    continue
                hits.append(
                    Document(
                        page_content=row["text"],
                        metadata={**row["meta"], "score": float(score)},
                    )
                )
                seen.add(row["text"])
        return sorted(hits, key=lambda d: -d.metadata["score"])

    def get_representative_chunks(self, namespaces: List[str], k: int = 6) -> List[Document]:
        """Return ordered representative chunks from flat.npz for broad/overview queries."""
        if not namespaces:
            return []
        per_ns = max(2, k // max(1, len(namespaces)))
        collected = []
        for namespace in dict.fromkeys(namespaces):
            path = self.path(namespace) / "flat.npz"
            with self.lock:
                if path.is_symlink() or not path.is_file():
                    continue
                try:
                    with np.load(path, allow_pickle=False) as data:
                        rows = json.loads(data["meta"].tobytes()).get("rows", [])
                except (OSError, ValueError, KeyError, TypeError):
                    continue
            for row in rows[:per_ns]:
                collected.append(
                    Document(
                        page_content=row["text"],
                        metadata={**row["meta"], "namespace": namespace, "score": 1.0},
                    )
                )
        return collected[:k]

    def has_available_index(self, namespaces: List[str]) -> bool:
        """Return True if at least one namespace has a valid flat.npz index."""
        return any((self.path(ns) / "flat.npz").is_file() for ns in (namespaces or []))

    def delete_vector_store(self, namespace: str) -> bool:
        with self.lock:
            folder = self.path(namespace)
            if folder.exists():
                for name in ("flat.npz", "index.faiss", "index.pkl"):
                    (folder / name).unlink(missing_ok=True)
                folder.rmdir()
        return True


vector_store = LocalVectorStore()
