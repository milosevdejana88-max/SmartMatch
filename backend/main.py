"""
Mnjenje – server za istraživanje javnog mnjenja sa integrisanom bazom podataka.

Pokretanje (lokalno):
    pip install -r requirements.txt
    MNJENJE_ADMIN_PASSWORD="vasa-lozinka" uvicorn main:app --host 0.0.0.0 --port 8000

Baza: SQLite fajl (podrazumevano ./data/mnjenje.db, menja se promenljivom MNJENJE_DB).
"""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE = Path(__file__).resolve().parent
FRONTEND = Path(os.environ.get("MNJENJE_FRONTEND", BASE.parent / "frontend"))
DB_PATH = Path(os.environ.get("MNJENJE_DB", BASE / "data" / "mnjenje.db"))
ADMIN_PASSWORD = os.environ.get("MNJENJE_ADMIN_PASSWORD", "")
SECRET = os.environ.get("MNJENJE_SECRET") or hashlib.sha256(("mnjenje:" + ADMIN_PASSWORD).encode()).hexdigest()
TOKEN_TTL = 60 * 60 * 24 * 14  # 14 dana
MAX_BODY = 256 * 1024  # najveći dozvoljeni odgovor ispitanika (bajtova)



# ---------------- baza ----------------
SCHEMA = """
CREATE TABLE IF NOT EXISTS studies (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY,
    study_id TEXT NOT NULL REFERENCES studies(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_responses_study ON responses(study_id);
"""


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA journal_mode = WAL")
    try:
        yield con
        con.commit()
    finally:
        con.close()


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + "Z"


def new_id(prefix: str) -> str:
    return prefix + secrets.token_hex(6)


@asynccontextmanager
async def lifespan(_app):
    init_db()
    yield


app = FastAPI(title="Mnjenje", version="1.0.0", docs_url="/api/docs", redoc_url=None, lifespan=lifespan)


# ---------------- autentifikacija ----------------
def make_token() -> str:
    exp = str(int(time.time()) + TOKEN_TTL)
    sig = hmac.new(SECRET.encode(), exp.encode(), hashlib.sha256).hexdigest()
    return exp + "." + sig


def check_token(token: str) -> bool:
    try:
        exp, sig = token.split(".", 1)
    except ValueError:
        return False
    good = hmac.new(SECRET.encode(), exp.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, good) and int(exp) > time.time()


def require_admin(x_admin_token: str = Header(default="")) -> None:
    if not ADMIN_PASSWORD:
        raise HTTPException(500, "Server nije podešen: postavite promenljivu MNJENJE_ADMIN_PASSWORD.")
    if not check_token(x_admin_token):
        raise HTTPException(401, "Potrebna je prijava.")


class Login(BaseModel):
    password: str


@app.post("/api/login")
def login(body: Login):
    if not ADMIN_PASSWORD:
        raise HTTPException(500, "Server nije podešen: postavite promenljivu MNJENJE_ADMIN_PASSWORD.")
    if not hmac.compare_digest(body.password.encode(), ADMIN_PASSWORD.encode()):
        time.sleep(0.5)
        raise HTTPException(401, "Pogrešna lozinka.")
    return {"token": make_token()}


@app.get("/api/session")
def session(x_admin_token: str = Header(default="")):
    return {"authed": bool(ADMIN_PASSWORD) and check_token(x_admin_token), "configured": bool(ADMIN_PASSWORD)}


@app.get("/api/health")
def health():
    return {"app": "mnjenje", "ok": True, "configured": bool(ADMIN_PASSWORD)}


# ---------------- istraživanja ----------------
def validate_study(s: dict) -> None:
    if not isinstance(s.get("constructs"), list) or not isinstance(s.get("paths"), list):
        raise HTTPException(422, "Istraživanje mora imati liste 'constructs' i 'paths'.")
    if not s.get("name"):
        raise HTTPException(422, "Istraživanje mora imati naziv.")


@app.get("/api/studies", dependencies=[Depends(require_admin)])
def list_studies():
    with db() as con:
        rows = con.execute("SELECT data FROM studies ORDER BY created_at DESC").fetchall()
    return [json.loads(r["data"]) for r in rows]


@app.get("/api/studies/{sid}", dependencies=[Depends(require_admin)])
def get_study(sid: str):
    with db() as con:
        r = con.execute("SELECT data FROM studies WHERE id = ?", (sid,)).fetchone()
    if not r:
        raise HTTPException(404, "Istraživanje ne postoji.")
    return json.loads(r["data"])


@app.put("/api/studies/{sid}", dependencies=[Depends(require_admin)])
def put_study(sid: str, study: dict[str, Any]):
    study["id"] = sid
    validate_study(study)
    study.setdefault("createdAt", now_iso())
    with db() as con:
        old = con.execute("SELECT data FROM studies WHERE id = ?", (sid,)).fetchone()
        if old and "share" not in study:  # link za klijenta menja se samo preko /share
            prev = json.loads(old["data"]).get("share")
            if prev:
                study["share"] = prev
        con.execute(
            "INSERT INTO studies(id, data, created_at, updated_at) VALUES(?,?,?,?) "
            "ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
            (sid, json.dumps(study, ensure_ascii=False), study["createdAt"], now_iso()),
        )
    return study


@app.delete("/api/studies/{sid}", status_code=204, dependencies=[Depends(require_admin)])
def delete_study(sid: str):
    with db() as con:
        con.execute("DELETE FROM responses WHERE study_id = ?", (sid,))
        con.execute("DELETE FROM studies WHERE id = ?", (sid,))


# ---------------- odgovori ----------------
@app.get("/api/studies/{sid}/responses", dependencies=[Depends(require_admin)])
def list_responses(sid: str):
    with db() as con:
        rows = con.execute("SELECT data FROM responses WHERE study_id = ? ORDER BY created_at", (sid,)).fetchall()
    return [json.loads(r["data"]) for r in rows]


@app.delete("/api/studies/{sid}/responses/{rid}", status_code=204, dependencies=[Depends(require_admin)])
def delete_response(sid: str, rid: str):
    with db() as con:
        con.execute("DELETE FROM responses WHERE id = ? AND study_id = ?", (rid, sid))


class Bulk(BaseModel):
    responses: list[dict[str, Any]]


@app.post("/api/studies/{sid}/responses/bulk", dependencies=[Depends(require_admin)])
def bulk_insert(sid: str, body: Bulk):
    get_study(sid)
    n = 0
    with db() as con:
        for r in body.responses:
            r["studyId"] = sid
            r["id"] = r.get("id") or new_id("r-")
            r.setdefault("createdAt", now_iso())
            con.execute(
                "INSERT OR REPLACE INTO responses(id, study_id, data, created_at) VALUES(?,?,?,?)",
                (r["id"], sid, json.dumps(r, ensure_ascii=False), r["createdAt"]),
            )
            n += 1
    return {"inserted": n}


# ---------------- javni deo (ispitanici) ----------------
PUBLIC_FIELDS = ("id", "name", "intro", "thanks", "status", "scale", "demographics", "constructs", "touchpoints")
QUALITY_FIELDS = ("attention",)


@app.get("/api/public/studies/{sid}")
def public_study(sid: str):
    with db() as con:
        r = con.execute("SELECT data FROM studies WHERE id = ?", (sid,)).fetchone()
    if not r:
        raise HTTPException(404, "Upitnik ne postoji.")
    s = json.loads(r["data"])
    out = {k: s.get(k) for k in PUBLIC_FIELDS}
    q = s.get("quality") or {}
    out["quality"] = {k: bool(q.get(k)) for k in QUALITY_FIELDS}
    aw = s.get("awareness") or {}
    # Tačni odgovori za prisećanje i oznake sponzora se NE šalju ispitanicima.
    out["awareness"] = {
        "enabled": bool(aw.get("enabled")),
        "recall": [{"cue": q.get("cue", ""), "answers": []} for q in aw.get("recall", [])],
        "recognition": [{"name": b.get("name", "")} for b in aw.get("recognition", [])],
    }
    return out


def _clean_int_list(v, limit):
    if not isinstance(v, list):
        return []
    return sorted({int(x) for x in v if isinstance(x, (int, float)) and 0 <= int(x) < limit})


@app.post("/api/public/studies/{sid}/responses")
async def submit(sid: str, request: Request):
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413, "Odgovor je prevelik.")
    try:
        body = json.loads(raw)
    except ValueError:
        raise HTTPException(400, "Neispravan format odgovora.")
    with db() as con:
        r = con.execute("SELECT data FROM studies WHERE id = ?", (sid,)).fetchone()
    if not r:
        raise HTTPException(404, "Upitnik ne postoji.")
    s = json.loads(r["data"])
    if s.get("status") != "open":
        raise HTTPException(403, "Upitnik je zatvoren.")
    pts = int((s.get("scale") or {}).get("points", 5))
    valid_items = {f"{c['code']}_{i + 1}" for c in s.get("constructs", []) for i in range(len(c.get("items", [])))}
    items = {k: int(v) for k, v in (body.get("items") or {}).items() if k in valid_items and isinstance(v, (int, float)) and 1 <= int(v) <= pts}
    demo = {d["id"]: str((body.get("demo") or {}).get(d["id"], ""))[:200] for d in s.get("demographics", [])
            if str((body.get("demo") or {}).get(d["id"], "")) in d.get("options", [])}
    aw = s.get("awareness") or {}
    recall = [str(x)[:120] for x in (body.get("recall") or [])][: len(aw.get("recall", []))]
    resp = {
        "id": new_id("r-"),
        "studyId": sid,
        "createdAt": now_iso(),
        "demo": demo,
        "items": items,
        "recall": recall,
        "recognition": _clean_int_list(body.get("recognition"), len(aw.get("recognition", []))),
        "touchpoints": _clean_int_list(body.get("touchpoints"), len(s.get("touchpoints", []))),
        "durationSec": int(body.get("durationSec") or 0) if str(body.get("durationSec") or "0").isdigit() else None,
    }
    attn = body.get("attn")
    if (s.get("quality") or {}).get("attention") and isinstance(attn, (int, float)) and 1 <= int(attn) <= pts:
        resp["attn"] = int(attn)
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "")
    ip_hash = hashlib.sha256((SECRET + ip.split(",")[0].strip()).encode()).hexdigest()[:16]
    with db() as con:
        con.execute(
            "INSERT INTO responses(id, study_id, data, created_at, ip_hash) VALUES(?,?,?,?,?)",
            (resp["id"], sid, json.dumps(resp, ensure_ascii=False), resp["createdAt"], ip_hash),
        )
    return {"id": resp["id"]}


# ---------------- link za klijenta (samo pregled) ----------------
def _load_study(sid: str) -> dict:
    with db() as con:
        r = con.execute("SELECT data FROM studies WHERE id = ?", (sid,)).fetchone()
    if not r:
        raise HTTPException(404, "Istraživanje ne postoji.")
    return json.loads(r["data"])


def _save_study(s: dict) -> None:
    with db() as con:
        con.execute("UPDATE studies SET data = ?, updated_at = ? WHERE id = ?", (json.dumps(s, ensure_ascii=False), now_iso(), s["id"]))


@app.post("/api/studies/{sid}/share", dependencies=[Depends(require_admin)])
def create_share(sid: str):
    s = _load_study(sid)
    token = (s.get("share") or {}).get("token") or secrets.token_urlsafe(12)
    s["share"] = {"token": token}
    _save_study(s)
    return {"token": token}


@app.delete("/api/studies/{sid}/share", status_code=204, dependencies=[Depends(require_admin)])
def revoke_share(sid: str):
    s = _load_study(sid)
    s.pop("share", None)
    _save_study(s)


CLIENT_HIDDEN = ("share", "createdAt", "updatedAt", "description")


@app.get("/api/client/{token}")
def client_view(token: str):
    if len(token) < 10:
        raise HTTPException(404, "Link nije važeći.")
    with db() as con:
        r = con.execute("SELECT id, data FROM studies WHERE json_extract(data, '$.share.token') = ?", (token,)).fetchone()
        if not r:
            raise HTTPException(404, "Link nije važeći ili je ukinut.")
        rows = con.execute("SELECT data FROM responses WHERE study_id = ? ORDER BY created_at", (r["id"],)).fetchall()
    s = {k: v for k, v in json.loads(r["data"]).items() if k not in CLIENT_HIDDEN}
    responses = []
    for row in rows:
        d = json.loads(row["data"])
        d.pop("createdAt", None)
        responses.append(d)
    return {"study": s, "responses": responses}


# ---------------- frontend ----------------
@app.get("/s/{sid}")
def survey_link(sid: str):
    return RedirectResponse(url=f"/#anketa-{sid}")


@app.get("/k/{token}")
def client_link(token: str):
    return RedirectResponse(url=f"/#klijent-{token}")


@app.exception_handler(404)
async def not_found(request: Request, exc):
    if request.url.path.startswith("/api/"):
        return JSONResponse({"detail": getattr(exc, "detail", "Nije pronađeno.")}, status_code=404)
    return FileResponse(FRONTEND / "index.html")


if FRONTEND.exists():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
