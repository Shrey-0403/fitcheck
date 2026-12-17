# FitCheck

**Should I buy it?** Snap a photo of a piece of clothing and FitCheck tells you whether it's worth buying, based on the closet you already own.

It counts how many **new outfits** the item unlocks with your clothes, checks whether it's **redundant** with something you already have, estimates **cost per wear** and **sustainability impact**, and gives one 0–100 score: **BUY / CONSIDER / SKIP**.

<p>
  <img src="screenshots/final-closet.png" width="30%" alt="Closet view" />
  <img src="screenshots/final-buy-result.png" width="30%" alt="Verdict" />
  <img src="screenshots/final-buy-result-outfits.png" width="30%" alt="Outfits the item unlocks" />
</p>

Built at a hackathon by [@Humbalumba](https://github.com/Humbalumba) and [@Shrey-0403](https://github.com/Shrey-0403).

## How it works

```
photo ──► Gemini: find every garment + attributes (category, color, fabric, formality…)
      ──► SegFormer: cut each garment out of the photo
      ──► FashionCLIP embeddings ──► FAISS: is this a near-duplicate of something you own?
      ──► OutfitTransformer: score outfits the new item makes with your closet
      ──► verdict: 0–100 score, BUY / CONSIDER / SKIP, cost per wear, CO₂e per wear
```

| Stage | What happens | Code |
|---|---|---|
| Detect | One Gemini call returns bounding boxes and structured attributes for every garment in the photo (falls back to FashionCLIP zero-shot when offline) | `backend/app/gemini.py`, `backend/app/pipeline.py` |
| Segment | SegFormer masks with a quality gate; poor masks fall back to plain crops | `backend/app/segment.py` |
| Redundancy | 0.7 × image cosine (FAISS) + 0.3 × text cosine; ≥ 0.88 = near duplicate | `backend/app/vectors.py`, `backend/app/evaluate.py` |
| Outfits | Slot-by-slot search scored by OutfitTransformer, calibrated per outfit size | `backend/app/evaluate.py`, `backend/app/scoring.py` |
| Verdict | Pure, unit-tested scoring math | `backend/app/verdict.py` |
| Sustainability | Fibre-level CO₂e and water estimates from published LCA data | `backend/app/sustainability.py`, [`docs/SUSTAINABILITY.md`](docs/SUSTAINABILITY.md) |

## Tech stack

- **Backend:** Python, FastAPI, SQLite, FAISS, PyTorch (CPU), Hugging Face Transformers
- **Models:** OutfitTransformer, FashionCLIP, SegFormer B2 (clothes), Google Gemini
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, mobile-first
- **Testing:** pytest suite that runs offline with Gemini disabled

## Run it locally

```bash
# backend
cd backend
uv venv --python 3.12 .venv && source .venv/bin/activate
uv pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision
uv pip install -r requirements.txt
export GEMINI_API_KEY=...                     # optional: offline fallback works without it
python scripts/seed_demo_closet.py --reset    # demo closet from Polyvore
./run.sh                                      # http://localhost:8000

# frontend (new terminal)
cd frontend
npm install
npm run dev                                   # http://localhost:3000
```

No backend? `NEXT_PUBLIC_MOCK=1 npm run dev` runs the UI on in-browser fixtures.

Tests: `cd backend && python -m pytest tests -q`

More detail: [backend README](backend/README.md) · [frontend README](frontend/README.md) · [API reference](API.md) · [credits and licenses](CREDITS.md)
