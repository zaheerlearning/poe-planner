"""
PoE Speed Server — a tiny, standalone speed-test backend.

Only four jobs: serve bytes (download), accept bytes (upload), answer a quick
ping (latency), and report the caller's IP. No database, no auth — those live
in Supabase. This keeps the service trivial to deploy and maintain.

Run locally:   uvicorn app:app --reload --port 8800
Deploy:        see README.md (Render one-click via render.yaml)
"""
import os
import time

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="PoE Speed Server")

# CORS: comma-separated origins via ALLOWED_ORIGINS, or "*" for any.
_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
_allow = ["*"] if _origins == "*" else [o.strip() for o in _origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

MAX_BYTES = 50_000_000  # cap a single transfer at 50 MB


@app.get("/api/health")
def health():
    return {"service": "poe-speed-server", "ok": True}


@app.get("/api/speed/ip")
def ip(request: Request):
    fwd = request.headers.get("x-forwarded-for")
    client = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
    return {"ip": client}


@app.get("/api/speed/ping")
def ping():
    # Tiny payload; the client measures round-trip time around this call.
    return {"t": time.time()}


@app.get("/api/speed/download")
def download(bytes: int = 8_000_000):
    n = max(1, min(int(bytes), MAX_BYTES))
    return Response(
        content=b"\x00" * n,
        media_type="application/octet-stream",
        headers={"Cache-Control": "no-store"},
    )


@app.post("/api/speed/upload")
async def upload(request: Request):
    body = await request.body()
    return {"ok": True, "bytes": len(body)}
