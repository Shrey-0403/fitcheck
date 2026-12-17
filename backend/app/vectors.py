"""fashion-clip embeddings + closet index (cosine via inner product on L2-normalized vectors).

The index is an exact inner-product search (FAISS IndexFlatIP). VECTOR_BACKEND picks the engine:
  faiss  (default on Linux / Docker)
  numpy  (default on macOS): the same exact search in NumPy. torch and faiss-cpu each bundle their own OpenMP
         runtime on macOS, and the second one to start aborts the process ("OMP: Error #15"), so FAISS can't run
         next to the models there. Closets are at most a few hundred items, so NumPy is just as fast.
Both engines return identical results (tests/test_vectors.py)."""
from __future__ import annotations

import logging
import os
import sys
import threading

import numpy as np
from PIL import Image

from . import config, db
from .models_runtime import get_fashion_clip

log = logging.getLogger("fitcheck.vectors")
FCLIP_KIND = "fclip"
FCLIP_DIM = 512
VECTOR_BACKEND = os.environ.get("VECTOR_BACKEND", "numpy" if sys.platform == "darwin" else "faiss").strip().lower()


def _norm(x: np.ndarray) -> np.ndarray:
    x = np.asarray(x, dtype=np.float32)
    n = np.linalg.norm(x, axis=-1, keepdims=True)
    return x / np.clip(n, 1e-8, None)


def embed_images(images: list[Image.Image]) -> np.ndarray:
    proc, model, mlock = get_fashion_clip()
    import torch
    with mlock, torch.inference_mode():
        inputs = proc(images=[im.convert("RGB") for im in images], return_tensors="pt")
        feats = model.get_image_features(**inputs)
    return _norm(feats.numpy())


def embed_texts(texts: list[str]) -> np.ndarray:
    proc, model, mlock = get_fashion_clip()
    import torch
    with mlock, torch.inference_mode():
        inputs = proc(text=texts, return_tensors="pt", padding=True, truncation=True, max_length=77)
        feats = model.get_text_features(**inputs)
    return _norm(feats.numpy())


def embed_image_path(path: str) -> np.ndarray:
    with Image.open(path) as im:
        return embed_images([im])[0]


def ensure_fclip(item: dict) -> np.ndarray:
    """Get (or compute + store) the fashion-clip embedding of an item's white-background cutout."""
    v = db.get_embedding(item["id"], FCLIP_KIND, config.FASHION_CLIP_MODEL)
    if v is None:
        from .render import embedding_image_path  # verified Gemini render if any, else the cutout on white
        v = embed_image_path(embedding_image_path(item) or item["white_path"] or item["cutout_path"] or item["crop_path"])
        db.put_embedding(item["id"], FCLIP_KIND, config.FASHION_CLIP_MODEL, v)
    return v


class NumpyFlatIP:
    """Exact inner-product index with ids: the subset of faiss.IndexIDMap(IndexFlatIP) that ClosetIndex uses."""

    def __init__(self, dim: int):
        self.dim = dim
        self.vecs = np.zeros((0, dim), np.float32)
        self.ids = np.zeros(0, np.int64)

    @property
    def ntotal(self) -> int:
        return len(self.ids)

    def add_with_ids(self, x: np.ndarray, ids: np.ndarray) -> None:
        x = np.asarray(x, np.float32).reshape(-1, self.dim)
        self.vecs = np.concatenate([self.vecs, x])
        self.ids = np.concatenate([self.ids, np.asarray(ids, np.int64)])

    def remove_ids(self, ids: np.ndarray) -> int:
        keep = ~np.isin(self.ids, np.asarray(ids, np.int64))
        n = int((~keep).sum())
        self.vecs, self.ids = self.vecs[keep], self.ids[keep]
        return n

    def search(self, q: np.ndarray, k: int) -> tuple[np.ndarray, np.ndarray]:
        q = np.asarray(q, np.float32).reshape(-1, self.dim)
        scores = q @ self.vecs.T
        k = min(k, self.ntotal)
        order = np.argsort(-scores, axis=1, kind="stable")[:, :k]
        return np.take_along_axis(scores, order, axis=1), self.ids[order]


def new_flat_ip_index(dim: int):
    if VECTOR_BACKEND == "faiss":
        import faiss
        return faiss.IndexIDMap(faiss.IndexFlatIP(dim))
    if VECTOR_BACKEND != "numpy":
        raise ValueError(f"VECTOR_BACKEND must be 'faiss' or 'numpy', not {VECTOR_BACKEND!r}")
    return NumpyFlatIP(dim)


class ClosetIndex:
    """IndexIDMap(IndexFlatIP) over closet items; int64 ids map to item ids via a side table."""

    def __init__(self):
        self._lock = threading.RLock()
        self.index = None
        self.id_map: dict[int, str] = {}

    def _new(self):
        return new_flat_ip_index(FCLIP_DIM)

    def load_or_rebuild(self):
        """Built in memory from the embeddings stored in the database (per user; nothing on disk)."""
        with self._lock:
            self.rebuild(db.list_items(status="closet"))

    def rebuild(self, items: list[dict] | None = None):
        with self._lock:
            items = items if items is not None else db.list_items(status="closet")
            self.index, self.id_map = self._new(), {}
            vecs, fids = [], []
            for n, it in enumerate(items):
                vecs.append(ensure_fclip(it))
                fids.append(n + 1)
                self.id_map[n + 1] = it["id"]
            if vecs:
                self.index.add_with_ids(np.stack(vecs).astype(np.float32), np.array(fids, dtype=np.int64))
            self.save()
            log.info("Rebuilt %s closet index with %d closet items", VECTOR_BACKEND, len(vecs))

    def save(self):
        """No-op: the index is rebuilt from item_embeddings rows when an instance first needs it."""

    def add(self, item: dict):
        with self._lock:
            if self.index is None:
                self.load_or_rebuild()
            if item["id"] in self.id_map.values():
                return
            v = ensure_fclip(item)
            fid = (max(self.id_map) + 1) if self.id_map else 1
            self.index.add_with_ids(v[None, :].astype(np.float32), np.array([fid], dtype=np.int64))
            self.id_map[fid] = item["id"]
            self.save()

    def remove(self, item_id: str):
        with self._lock:
            if self.index is None:
                return
            fids = [f for f, s in self.id_map.items() if s == item_id]
            if fids:
                self.index.remove_ids(np.array(fids, dtype=np.int64))
                for f in fids:
                    del self.id_map[f]
                self.save()

    def search(self, vec: np.ndarray, k: int | None = None) -> list[tuple[str, float]]:
        with self._lock:
            if self.index is None:
                self.load_or_rebuild()
            if self.index.ntotal == 0:
                return []
            k = min(k or self.index.ntotal, self.index.ntotal)
            D, I = self.index.search(_norm(vec)[None, :].astype(np.float32), k)
            return [(self.id_map[int(i)], float(d)) for d, i in zip(D[0], I[0]) if int(i) in self.id_map]


class PerUserIndex:
    """closet_index facade: one in-memory ClosetIndex per user (picked from the request's user context)."""
    MAX_USERS = 200

    def __init__(self):
        self._lock = threading.RLock()
        self._by_user: dict[str, ClosetIndex] = {}

    def _get(self) -> ClosetIndex:
        uid = db.current_user_id()
        with self._lock:
            idx = self._by_user.pop(uid, None) or ClosetIndex()
            self._by_user[uid] = idx  # most recently used last
            while len(self._by_user) > self.MAX_USERS:
                self._by_user.pop(next(iter(self._by_user)))
            return idx

    def forget_user(self, uid: str) -> None:
        with self._lock:
            self._by_user.pop(uid, None)

    def load_or_rebuild(self):
        return self._get().load_or_rebuild()

    def rebuild(self, items=None):
        return self._get().rebuild(items)

    def add(self, item: dict):
        return self._get().add(item)

    def remove(self, item_id: str):
        return self._get().remove(item_id)

    def search(self, vec, k=None):
        idx = self._get()
        items = db.list_items(status="closet")  # another serverless instance may have changed this closet
        if idx.index is None or set(idx.id_map.values()) != {it["id"] for it in items}:
            idx.rebuild(items)
        return idx.search(vec, k)


closet_index = PerUserIndex()
