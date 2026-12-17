"""Closet index engines (app/vectors.py): the NumPy index must give exactly what FAISS IndexIDMap(IndexFlatIP) gives.

FAISS runs in a subprocess without torch: on macOS the two can't share a process (duplicate OpenMP runtimes abort),
which is why NumPy is the default there."""
import json
import subprocess
import sys

import numpy as np
import pytest

from app import vectors

DIM = 512


def _data(seed=0, n=60):
    rng = np.random.default_rng(seed)
    x = rng.standard_normal((n, DIM)).astype(np.float32)
    x /= np.linalg.norm(x, axis=1, keepdims=True)
    return x, np.arange(1, n + 1, dtype=np.int64)


def _ops(idx, x, ids):
    """add everything, remove a few, add one back, then search: returns (scores, ids) per query."""
    idx.add_with_ids(x[:50], ids[:50])
    idx.remove_ids(np.array([3, 7, 49], dtype=np.int64))
    idx.add_with_ids(x[50:], ids[50:])
    D, I = idx.search(x[:5], 10)
    return np.round(D, 5).tolist(), I.tolist(), idx.ntotal


def _faiss_script() -> str:
    """Standalone script (faiss + numpy only, never torch) running the same _data/_ops through FAISS."""
    import inspect
    return "\n".join(["import json", "import numpy as np", "import faiss", f"DIM = {DIM}",
                      inspect.getsource(_data), inspect.getsource(_ops),
                      "x, ids = _data()",
                      "print(json.dumps(_ops(faiss.IndexIDMap(faiss.IndexFlatIP(DIM)), x, ids)))"])


def test_numpy_index_matches_faiss(tmp_path):
    x, ids = _data()
    got = _ops(vectors.NumpyFlatIP(DIM), x, ids)
    r = subprocess.run([sys.executable, "-c", _faiss_script()], capture_output=True, text=True, timeout=120)
    if r.returncode != 0 and "No module named 'faiss'" in r.stderr:
        pytest.skip("faiss not installed")
    assert r.returncode == 0, r.stderr[-2000:]
    want = json.loads(r.stdout.strip().splitlines()[-1])
    assert got[2] == want[2] == 57
    assert got[1] == want[1]                                   # same ids in the same order
    assert np.allclose(got[0], want[0], atol=1e-4)             # same scores


def test_numpy_index_edge_cases():
    idx = vectors.NumpyFlatIP(4)
    assert idx.ntotal == 0
    idx.add_with_ids(np.eye(4, dtype=np.float32)[:2], np.array([10, 20]))
    D, I = idx.search(np.array([0, 1, 0, 0], np.float32), 5)  # k > ntotal: capped
    assert I.tolist() == [[20, 10]] and D[0, 0] == pytest.approx(1.0)
    assert idx.remove_ids(np.array([20, 99])) == 1 and idx.ntotal == 1


def test_backend_choice(monkeypatch):
    monkeypatch.setattr(vectors, "VECTOR_BACKEND", "numpy")
    assert isinstance(vectors.new_flat_ip_index(DIM), vectors.NumpyFlatIP)
    monkeypatch.setattr(vectors, "VECTOR_BACKEND", "annoy")
    with pytest.raises(ValueError):
        vectors.new_flat_ip_index(DIM)
