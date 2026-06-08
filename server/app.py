"""PoE Planner backend — one deployable service.

Responsibilities:
  * Auth (register / login / me) with JWT.
  * Plans + immutable versioning (save snapshot, list, get, diff, restore).
  * Speed-test endpoints (download / upload / latency / ip) — hosting-safe only.
  * AI-triage proxy (keeps the Anthropic key server-side).
  * App version + changelog.
  * Serves the built SPA (dist/) so it can run as a single service.

NOT here, by design: ping / traceroute / link-speed. Those measure the machine
they run on, so they live ONLY in the local on-site agent — exposing them from a
datacenter would produce confident, wrong numbers.
"""
from __future__ import annotations

import json
import os
import time

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import create_token, current_user, hash_password, verify_password
from db import Plan, PlanVersion, User, get_session, init_db
from versioning import deep_diff

APP_VERSION = "1.0.0"
CHANGELOG = [
    {"version": "1.0.0", "date": "2026-06-08",
     "notes": ["Accounts + login", "Plan versioning (save / diff / restore)",
               "Hosted speed test", "AI triage proxy"]},
]

ALLOWED_ORIGINS = [o for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o] or ["*"]

app = FastAPI(title="PoE Planner API", version=APP_VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup():
    init_db()


# ── schemas ────────────────────────────────────────────────────────────────
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    display_name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class PlanIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    site: str = Field(default="", max_length=200)
    data: dict
    diagnostics: dict | None = None
    note: str = Field(default="", max_length=500)


class VersionIn(BaseModel):
    data: dict
    diagnostics: dict | None = None
    note: str = Field(default="", max_length=500)


class TriageIn(BaseModel):
    diagnostics: dict
    plan: dict | None = None


def _user_dict(u: User) -> dict:
    return {"id": u.id, "email": u.email, "display_name": u.display_name}


def _version_dict(v: PlanVersion, include_data=False) -> dict:
    d = {"version_no": v.version_no, "note": v.note,
         "created_at": v.created_at.isoformat()}
    if include_data:
        d["data"] = json.loads(v.data_json)
        d["diagnostics"] = json.loads(v.diagnostics_json) if v.diagnostics_json else None
    return d


# ── auth ───────────────────────────────────────────────────────────────────
@app.post("/api/auth/register", response_model=TokenOut)
def register(body: RegisterIn, db: Session = Depends(get_session)):
    exists = db.scalar(select(User).where(User.email == body.email.lower()))
    if exists:
        raise HTTPException(409, "An account with that email already exists")
    user = User(email=body.email.lower(), password_hash=hash_password(body.password),
                display_name=body.display_name)
    db.add(user)
    db.commit()
    return TokenOut(access_token=create_token(user.id), user=_user_dict(user))


@app.post("/api/auth/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_session)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    return TokenOut(access_token=create_token(user.id), user=_user_dict(user))


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return _user_dict(user)


# ── plans + versioning ──────────────────────────────────────────────────────
def _owned_plan(plan_id: int, user: User, db: Session) -> Plan:
    plan = db.get(Plan, plan_id)
    if not plan or plan.user_id != user.id:
        raise HTTPException(404, "Plan not found")
    return plan


@app.get("/api/plans")
def list_plans(user: User = Depends(current_user), db: Session = Depends(get_session)):
    plans = db.scalars(select(Plan).where(Plan.user_id == user.id)
                       .order_by(Plan.updated_at.desc())).all()
    out = []
    for p in plans:
        latest = p.versions[-1] if p.versions else None
        out.append({"id": p.id, "name": p.name, "site": p.site,
                    "updated_at": p.updated_at.isoformat(),
                    "versions": len(p.versions),
                    "latest_version": latest.version_no if latest else 0})
    return out


@app.post("/api/plans")
def create_plan(body: PlanIn, user: User = Depends(current_user),
                db: Session = Depends(get_session)):
    plan = Plan(user_id=user.id, name=body.name, site=body.site)
    db.add(plan)
    db.flush()
    v = PlanVersion(plan_id=plan.id, version_no=1, note=body.note or "Initial version",
                    data_json=json.dumps(body.data),
                    diagnostics_json=json.dumps(body.diagnostics) if body.diagnostics else "")
    db.add(v)
    db.commit()
    return {"id": plan.id, "name": plan.name, "site": plan.site, "latest_version": 1}


@app.get("/api/plans/{plan_id}")
def get_plan(plan_id: int, user: User = Depends(current_user),
             db: Session = Depends(get_session)):
    plan = _owned_plan(plan_id, user, db)
    latest = plan.versions[-1] if plan.versions else None
    return {"id": plan.id, "name": plan.name, "site": plan.site,
            "versions": [_version_dict(v) for v in plan.versions],
            "latest": _version_dict(latest, include_data=True) if latest else None}


@app.get("/api/plans/{plan_id}/versions/{n}")
def get_version(plan_id: int, n: int, user: User = Depends(current_user),
                db: Session = Depends(get_session)):
    plan = _owned_plan(plan_id, user, db)
    v = next((x for x in plan.versions if x.version_no == n), None)
    if not v:
        raise HTTPException(404, "Version not found")
    return _version_dict(v, include_data=True)


@app.post("/api/plans/{plan_id}/versions")
def add_version(plan_id: int, body: VersionIn, user: User = Depends(current_user),
                db: Session = Depends(get_session)):
    plan = _owned_plan(plan_id, user, db)
    next_no = (plan.versions[-1].version_no + 1) if plan.versions else 1
    v = PlanVersion(plan_id=plan.id, version_no=next_no, note=body.note,
                    data_json=json.dumps(body.data),
                    diagnostics_json=json.dumps(body.diagnostics) if body.diagnostics else "")
    db.add(v)
    db.commit()
    return {"version_no": next_no}


@app.get("/api/plans/{plan_id}/diff")
def diff_versions(plan_id: int, frm: int, to: int,
                  user: User = Depends(current_user), db: Session = Depends(get_session)):
    plan = _owned_plan(plan_id, user, db)
    va = next((x for x in plan.versions if x.version_no == frm), None)
    vb = next((x for x in plan.versions if x.version_no == to), None)
    if not va or not vb:
        raise HTTPException(404, "Version not found")
    changes = deep_diff(json.loads(va.data_json), json.loads(vb.data_json))
    return {"from": frm, "to": to, "changes": changes}


@app.post("/api/plans/{plan_id}/restore/{n}")
def restore_version(plan_id: int, n: int, user: User = Depends(current_user),
                    db: Session = Depends(get_session)):
    plan = _owned_plan(plan_id, user, db)
    src = next((x for x in plan.versions if x.version_no == n), None)
    if not src:
        raise HTTPException(404, "Version not found")
    next_no = plan.versions[-1].version_no + 1
    v = PlanVersion(plan_id=plan.id, version_no=next_no,
                    note=f"Restored from v{n}",
                    data_json=src.data_json, diagnostics_json=src.diagnostics_json)
    db.add(v)
    db.commit()
    return {"version_no": next_no, "restored_from": n}


# ── speed test (hosting-safe) ────────────────────────────────────────────────
@app.get("/api/speed/ping")
def speed_ping():
    return {"t": time.time()}


@app.get("/api/speed/ip")
def speed_ip(request: Request):
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")
    return {"ip": ip}


@app.get("/api/speed/download")
def speed_download(bytes: int = 5_000_000):
    n = max(0, min(int(bytes), 50_000_000))

    def gen():
        block = os.urandom(65536)
        sent = 0
        while sent < n:
            chunk = block[: min(len(block), n - sent)]
            sent += len(chunk)
            yield chunk

    return StreamingResponse(gen(), media_type="application/octet-stream",
                             headers={"Cache-Control": "no-store",
                                      "Content-Length": str(n)})


@app.post("/api/speed/upload")
async def speed_upload(request: Request):
    t0 = time.perf_counter()
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
    dt = max(time.perf_counter() - t0, 1e-6)
    return {"bytes": total, "seconds": round(dt, 4),
            "mbps": round((total * 8) / dt / 1e6, 2)}


# ── AI triage (key stays server-side) ────────────────────────────────────────
@app.post("/api/triage")
def triage(body: TriageIn, user: User = Depends(current_user)):
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise HTTPException(503, "AI triage not configured on this server")
    prompt = (
        "You are a senior network engineer triaging a PoE/cabling drop. "
        "Given the diagnostics and (optionally) the PoE plan, give 2-4 concise, "
        "concrete next actions a technician can take on-site. Be specific about "
        "likely physical causes (bad pair, patch cable, port, run length).\n\n"
        f"DIAGNOSTICS:\n{json.dumps(body.diagnostics, indent=2)}\n\n"
        f"PLAN:\n{json.dumps(body.plan, indent=2) if body.plan else 'n/a'}"
    )
    try:
        r = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": api_key, "anthropic-version": "2023-06-01",
                     "content-type": "application/json"},
            json={"model": "claude-sonnet-4-20250514", "max_tokens": 600,
                  "messages": [{"role": "user", "content": prompt}]},
            timeout=30,
        )
        r.raise_for_status()
        data = r.json()
        text = "".join(b.get("text", "") for b in data.get("content", [])
                       if b.get("type") == "text")
        return {"recommendations": text.strip()}
    except httpx.HTTPError as e:
        raise HTTPException(502, f"AI triage upstream error: {e}")


# ── meta ─────────────────────────────────────────────────────────────────────
@app.get("/api/version")
def version():
    return {"version": APP_VERSION, "changelog": CHANGELOG}


@app.get("/api/health")
def health():
    return {"ok": True, "service": "poe-planner-api", "version": APP_VERSION}


# ── static SPA (optional; serve dist/ if present) ────────────────────────────
_DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
if os.path.isdir(_DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(_DIST, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        candidate = os.path.normpath(os.path.join(_DIST, full_path))
        if candidate.startswith(os.path.normpath(_DIST)) and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_DIST, "index.html"))
