# PoE Planner — backend

One FastAPI service: accounts, plan versioning, hosted speed test, AI-triage
proxy, and (optionally) serving the built SPA.

## Run locally
```bash
pip install -r requirements.txt
SECRET_KEY=dev uvicorn app:app --reload --port 8810   # http://127.0.0.1:8810
```
Dev uses SQLite (./poe.db). No setup needed.

## Test
```bash
python test_api.py    # 24 checks: auth + versioning + speed + meta
```

## Deploy (Render, free)
Push the repo; Render reads `render.yaml` (web service + free Postgres). Set
`ALLOWED_ORIGINS` to your app origin and, optionally, `ANTHROPIC_API_KEY` to
enable AI triage. `SECRET_KEY` and `DATABASE_URL` are wired automatically.

## API
- `POST /api/auth/register|login`, `GET /api/auth/me`
- `GET/POST /api/plans`, `GET /api/plans/{id}`
- `GET /api/plans/{id}/versions/{n}`, `POST /api/plans/{id}/versions`
- `GET /api/plans/{id}/diff?frm=&to=`, `POST /api/plans/{id}/restore/{n}`
- `GET /api/speed/download|ping|ip`, `POST /api/speed/upload`
- `POST /api/triage` (auth; needs ANTHROPIC_API_KEY)
- `GET /api/version`, `GET /api/health`

## Security
Bcrypt password hashing; JWT from `SECRET_KEY`; per-user plan ownership checks;
the Anthropic key stays server-side. Ping/traceroute/link-speed are deliberately
NOT here — they belong to the local on-site agent (they'd measure the server).
