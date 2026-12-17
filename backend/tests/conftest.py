"""Test setup: every run gets its own throwaway SQLite database, data dir and media store, plus one signed-in test user.

Isolation: DATABASE_URL / POSTGRES_URL are overridden, so tests never touch your dev database (backend/data/
fitcheck-local.db) or a Postgres/Neon database configured in your shell. Media stays on local disk (no S3 / Blob).

Users: every function in app/db.py works on the current user's rows only (NoUserContext otherwise). An autouse
fixture runs each test as TEST_USER_ID, and the `client` fixture sends a real signed JWT for that user, so requests go
through the same auth as production (app/auth.py::require_user).

Demo closet: seed it once with `python scripts/seed_demo_closet.py --for-tests` (writes ../fitcheck-testdata next to
the repo, or $FITCHECK_TEST_DATA_DIR). Each run starts from a copy of that dir, so tests can't change it. Without it,
the test user's closet starts empty and tests that need it (`demo_closet`, `candidates`, `closet_item`) skip.

Gemini is switched off (FITCHECK_GEMINI_OFF=1) so tests never spend quota; FITCHECK_TEST_GEMINI=1 re-enables it."""
import os
import shutil
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
_tmp = Path(tempfile.mkdtemp(prefix="fitcheck_test_"))
TEST_DATA = Path(os.environ.get("FITCHECK_TEST_DATA_DIR") or BACKEND.parent.parent / "fitcheck-testdata")
if (TEST_DATA / "fitcheck-test.db").exists():  # seeded demo closet: start from a copy
    src, dst = sqlite3.connect(TEST_DATA / "fitcheck-test.db"), sqlite3.connect(_tmp / "fitcheck-test.db")
    src.backup(dst)  # consistent snapshot, including WAL contents
    dst.close()
    src.close()
    if (TEST_DATA / "media").exists():
        shutil.copytree(TEST_DATA / "media", _tmp / "media")

# ---- isolation: set before any app module is imported (app/config.py and app/db.py read these at import / first use)
os.environ["FITCHECK_DATA_DIR"] = str(_tmp)
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp / 'fitcheck-test.db'}"
os.environ.pop("POSTGRES_URL", None)
os.environ["MEDIA_STORE"] = "local"
os.environ.pop("FITCHECK_MEDIA_STORE", None)
os.environ["FITCHECK_FAISS"] = str(_tmp / "closet.faiss")
os.environ["BACKEND_JWT_SECRET"] = "test-only-jwt-secret-" + "x" * 32
os.environ.setdefault("FITCHECK_PRICE_BACKFILL", "0")  # no startup backfill thread racing the tests (tested directly)
os.environ.setdefault("FITCHECK_WARMUP", "0")
os.environ.setdefault("FITCHECK_WARDROBE_WARM", "0")
# same local model cache as run.sh, and never reach out to the Hugging Face hub from tests (offline + fast)
os.environ.setdefault("HF_HOME", str(BACKEND / "models" / "hf"))
if (Path(os.environ["HF_HOME"]) / "hub").exists():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
if os.environ.get("FITCHECK_TEST_GEMINI") != "1":
    os.environ["FITCHECK_GEMINI_OFF"] = "1"

TEST_USER_ID = "u_test"  # also in scripts/seed_demo_closet.py
TEST_USER_EMAIL = "test@fitcheck.test"


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(_tmp, ignore_errors=True)


@pytest.fixture(scope="session")
def test_user():
    """Create the schema (Alembic) and the test user once per run."""
    from app import db
    from app import models as m
    db.init_db()
    with db.tx() as c:
        if c.execute(m.users.select().where(m.users.c.id == TEST_USER_ID)).first() is None:
            c.execute(m.users.insert().values(id=TEST_USER_ID, email=TEST_USER_EMAIL, first_name="Test"))
    return TEST_USER_ID


@pytest.fixture(autouse=True)
def _as_test_user(test_user):
    """Run every test as the test user (what require_user() does for a real request)."""
    from app import db
    tok = db.set_user(test_user)
    yield
    db._current_user.reset(tok)


def auth_header(uid: str = TEST_USER_ID) -> dict:
    """A valid API token for `uid`, signed the way the frontend's /api/auth/token mints it."""
    import jwt
    from sqlalchemy import select
    from app import auth, db
    from app import models as m
    with db.tx() as c:
        ver = c.execute(select(m.users.c.token_version).where(m.users.c.id == uid)).scalar()
    now = int(time.time())
    tok = jwt.encode({"sub": uid, "ver": ver, "iat": now, "exp": now + 3000, "aud": auth.JWT_AUDIENCE,
                      "iss": auth.JWT_ISSUER}, os.environ["BACKEND_JWT_SECRET"], algorithm="HS256")
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="session")
def client(test_user):
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app, headers=auth_header(test_user)) as c:
        yield c


@pytest.fixture(scope="session")
def candidates(test_user):
    """Held-out demo candidates by test_key (seeded Polyvore closet). Looked up once per run, like the seeded ids:
    a test may later move one into the closet (test_candidate_add_to_closet)."""
    from app import db
    with db.as_user(test_user):
        found = {c["attributes"]["test_key"]: c["id"] for c in db.list_items(status="candidate")
                 if c["attributes"].get("test_key")}
    if not found:
        pytest.skip("demo closet not seeded: run scripts/seed_demo_closet.py --for-tests")
    return found


@pytest.fixture
def demo_closet():
    """Skip unless the test user's closet has the seeded demo items."""
    from app import db
    if not db.list_items(status="closet"):
        pytest.skip("demo closet not seeded: run scripts/seed_demo_closet.py --for-tests")


@pytest.fixture
def fashion_clip():
    """Skip unless the fashion-clip weights are in the local Hugging Face cache (tests run offline)."""
    hub = Path(os.environ["HF_HOME"]) / "hub" / "models--patrickjohncyh--fashion-clip"
    if not hub.exists():
        pytest.skip("fashion-clip weights not downloaded (start the backend once to fetch them)")


@pytest.fixture
def closet_item():
    """closet_item(category) -> the first closet item of that category, or skip if the demo closet isn't seeded."""
    from app import db

    def pick(category: str = "top") -> dict:
        it = next((x for x in db.list_items(status="closet") if x["category"] == category), None)
        if it is None:
            pytest.skip(f"no '{category}' in the test closet: run scripts/seed_demo_closet.py --for-tests")
        return it
    return pick
