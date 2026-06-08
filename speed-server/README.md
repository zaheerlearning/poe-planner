# PoE Speed Server

Tiny standalone speed-test backend for the PoE Planner Diagnostics tab.
No database, no auth (those live in Supabase). Endpoints:

- `GET  /api/health`            — liveness
- `GET  /api/speed/ip`          — caller's public IP
- `GET  /api/speed/ping`        — latency probe (client times the round trip)
- `GET  /api/speed/download?bytes=N` — N bytes of payload (≤ 50 MB)
- `POST /api/speed/upload`      — accepts bytes, returns the count

## Deploy on Render (free)
1. Push this repo to GitHub (already done).
2. render.com → New → Web Service → connect the repo.
3. Render reads `render.yaml`. Confirm: runtime Python, root dir `speed-server`,
   start `uvicorn app:app --host 0.0.0.0 --port $PORT`.
4. Set env var `ALLOWED_ORIGINS` to your site, e.g. `https://poe-planner.netlify.app`.
5. Deploy, then copy the service URL (e.g. `https://poe-speed-server.onrender.com`).
6. In Netlify, set `VITE_API_BASE` to that URL and redeploy the site.

Note: Render's free tier sleeps after inactivity, so the first speed test after
idle may take a few seconds to wake the server.
