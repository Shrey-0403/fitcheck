# FitCheck

**Should I buy it?** Snap a photo of a piece of clothing (or paste a product link) and FitCheck tells you whether it's worth buying, based on the closet you already own.

It counts how many **new outfits** the item unlocks with your clothes, checks whether it's **redundant** with something you already have, estimates **cost per wear** and **sustainability impact**, and gives one 0–100 score: **BUY / CONSIDER / SKIP**.

<p>
  <img src="screenshots/readme-closet.jpg" width="32%" alt="My Closet: 40 items on racks" />
  <img src="screenshots/readme-detect.jpg" width="32%" alt="Photo of an item, detected and cut out" />
  <img src="screenshots/readme-verdict.jpg" width="32%" alt="Verdict: BUY 98/100, 41 new outfits" />
</p>

Built at a hackathon by [@Humbalumba](https://github.com/Humbalumba) and [@Shrey-0403](https://github.com/Shrey-0403).

## Try it

There is no public live demo: the backend runs several PyTorch models (about 1.8 GB of weights), so it needs a machine of its own rather than a free hosting tier. To try FitCheck, run it locally with Docker (see [Run it](#run-it)). To skip photographing your own clothes, load a 40-item demo closet with `scripts/seed_demo_closet.py` (see the [backend README](backend/README.md#seed-the-demo-closet)). It also works without a Gemini key, using an offline fallback.

## How it works

```
photo or link ──► Gemini: find every garment + attributes (category, color, fabric, formality…)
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
| Suggestions | "Better picks instead" / "Worth a look": live store searches, vetted against your closet | `backend/app/suggest.py` |
| Sustainability | Fibre-level CO₂e and water estimates from published LCA data | `backend/app/sustainability.py`, [`docs/SUSTAINABILITY.md`](docs/SUSTAINABILITY.md) |

## Architecture

```
browser ──► Next.js (Auth.js sign-in, proxies /api and /media)
              └──► FastAPI backend (JWT on every call, every query scoped to the user)
                     ├── Postgres  (users, closets, outfits, evaluations; Alembic migrations)
                     ├── S3 / MinIO (photos, served through signed URLs)
                     └── PyTorch models (CPU) + FAISS
```

- **Accounts:** email + password (argon2id, lockouts, rate limits) and optional Google sign-in. Details in [`docs/AUTH.md`](docs/AUTH.md).
- **Multi-user:** each user has their own closet; photos are private and only served through signed links.
- **Self-hostable:** four containers in `docker-compose.yml`. Details in [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Tech stack

- **Backend:** Python, FastAPI, PostgreSQL, Alembic, S3 (MinIO locally), FAISS, PyTorch (CPU), Hugging Face Transformers
- **Models:** OutfitTransformer, FashionCLIP, SegFormer B2 (clothes), Google Gemini
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Auth.js
- **Infra:** Docker Compose
- **Testing:** pytest suite that runs offline with Gemini disabled

## Run it

**With Docker** (everything, including Postgres and MinIO):

```bash
python3 deploy/init_env.py --public-url http://localhost:3000   # writes .env with fresh secrets
docker compose up -d --build                                    # http://localhost:3000
```

The backend needs the model weights in `backend/models/` (about 1.8 GB); see [`docs/DEPLOY.md`](docs/DEPLOY.md).

**Without Docker** (SQLite and local disk, for development):

```bash
# backend
cd backend
uv venv --python 3.12 .venv && source .venv/bin/activate
uv pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision
uv pip install -r requirements.txt
export GEMINI_API_KEY=...                     # optional: offline fallback works without it
./run.sh                                      # http://localhost:8000

# frontend (new terminal)
cd frontend
npm install
npm run dev                                   # http://localhost:3000
```

Tests: `cd backend && python -m pytest tests -q`

## License

The code is released under the [MIT License](LICENSE). The models and datasets it uses keep their own licenses, listed in [CREDITS.md](CREDITS.md); notably, the SegFormer clothes model is for research and non-commercial use only.

More detail: [backend README](backend/README.md) · [frontend README](frontend/README.md) · [API reference](API.md) · [credits and licenses](CREDITS.md)
