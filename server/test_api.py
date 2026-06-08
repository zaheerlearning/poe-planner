"""Backend API tests — run: python server/test_api.py
Uses FastAPI's TestClient against a throwaway SQLite DB.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Isolated DB + deterministic secret BEFORE importing the app.
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["SECRET_KEY"] = "test-secret-key-fixed"

from fastapi.testclient import TestClient  # noqa: E402
import app as appmod  # noqa: E402

appmod.init_db()  # TestClient (non-context) doesn't fire startup events
client = TestClient(appmod.app)

passed = 0
failed = 0


def check(name, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"\u2713 {name}")
    else:
        failed += 1
        print(f"\u2717 {name} {('- ' + str(detail)) if detail else ''}")


# ── auth ──
r = client.post("/api/auth/register",
                json={"email": "ZED@aviva.com", "password": "switchpoe123",
                      "display_name": "Zaheer"})
check("register returns token", r.status_code == 200 and "access_token" in r.json(), r.text)
token = r.json().get("access_token", "")
check("email normalized to lowercase", r.json()["user"]["email"] == "zed@aviva.com")

r = client.post("/api/auth/register",
                json={"email": "zed@aviva.com", "password": "another12345"})
check("duplicate register rejected (409)", r.status_code == 409, r.status_code)

r = client.post("/api/auth/register", json={"email": "x@y.com", "password": "short"})
check("short password rejected (422)", r.status_code == 422, r.status_code)

r = client.post("/api/auth/login", json={"email": "zed@aviva.com", "password": "wrongpass123"})
check("wrong password -> 401", r.status_code == 401, r.status_code)

r = client.post("/api/auth/login", json={"email": "zed@aviva.com", "password": "switchpoe123"})
check("login ok", r.status_code == 200 and "access_token" in r.json(), r.text)
token = r.json()["access_token"]
H = {"Authorization": f"Bearer {token}"}

check("me requires auth (401 without token)", client.get("/api/auth/me").status_code == 401)
r = client.get("/api/auth/me", headers=H)
check("me returns the user", r.status_code == 200 and r.json()["email"] == "zed@aviva.com")

# ── plans + versioning ──
check("plans list requires auth", client.get("/api/plans").status_code == 401)

plan_data_v1 = {"budget": 150, "energy": {"ratePerKwh": 0.15},
                "rows": [{"name": "Cameras", "quantity": 8, "cableLengthM": 50,
                          "actualWatts": 12, "standard": "at"}]}
r = client.post("/api/plans", headers=H,
                json={"name": "Lorain MDF", "site": "Lorain OH",
                      "data": plan_data_v1, "note": "first cut"})
check("create plan -> v1", r.status_code == 200 and r.json()["latest_version"] == 1, r.text)
pid = r.json()["id"]

# Save a changed v2: budget up, cable run longer.
plan_data_v2 = {"budget": 370, "energy": {"ratePerKwh": 0.15},
                "rows": [{"name": "Cameras", "quantity": 8, "cableLengthM": 90,
                          "actualWatts": 12, "standard": "at"}]}
r = client.post(f"/api/plans/{pid}/versions", headers=H,
                json={"data": plan_data_v2, "note": "bumped switch + longer run"})
check("save v2", r.status_code == 200 and r.json()["version_no"] == 2, r.text)

r = client.get(f"/api/plans/{pid}", headers=H)
body = r.json()
check("plan has 2 versions", len(body["versions"]) == 2, body)
check("latest carries data", body["latest"]["data"]["budget"] == 370)

r = client.get(f"/api/plans/{pid}/versions/1", headers=H)
check("get v1 data intact", r.status_code == 200 and r.json()["data"]["budget"] == 150)

# Diff v1 -> v2
r = client.get(f"/api/plans/{pid}/diff", headers=H, params={"frm": 1, "to": 2})
changes = {c["path"]: c for c in r.json()["changes"]}
check("diff finds budget change", changes.get("budget", {}).get("from") == 150
      and changes["budget"]["to"] == 370, changes.get("budget"))
check("diff finds cable run change",
      changes.get("rows[0].cableLengthM", {}).get("to") == 90, list(changes))

# Restore v1 -> creates v3 copying v1
r = client.post(f"/api/plans/{pid}/restore/1", headers=H)
check("restore creates v3", r.status_code == 200 and r.json()["version_no"] == 3, r.text)
r = client.get(f"/api/plans/{pid}/versions/3", headers=H)
check("restored v3 == v1 data", r.json()["data"]["budget"] == 150, r.text)

# Ownership isolation: a second user can't see the first user's plan.
r2 = client.post("/api/auth/register", json={"email": "other@x.com", "password": "password123"})
H2 = {"Authorization": f"Bearer {r2.json()['access_token']}"}
check("other user cannot read plan (404)",
      client.get(f"/api/plans/{pid}", headers=H2).status_code == 404)
check("other user sees empty plan list", client.get("/api/plans", headers=H2).json() == [])

# ── speed + meta ──
r = client.get("/api/speed/download", params={"bytes": 1048576})
check("download streams exact bytes", len(r.content) == 1048576, len(r.content))
r = client.post("/api/speed/upload", content=b"x" * 524288)
check("upload reports byte count", r.json()["bytes"] == 524288, r.text)
r = client.get("/api/version")
check("version + changelog", r.json()["version"] == "1.0.0" and len(r.json()["changelog"]) >= 1)
check("health ok", client.get("/api/health").json()["ok"] is True)

print(f"\n{passed}/{passed + failed} backend checks passed.")
sys.exit(1 if failed else 0)
