import json, os, sys, tempfile, importlib
from pathlib import Path
os.environ["MNJENJE_ADMIN_PASSWORD"] = "test-lozinka"
os.environ["MNJENJE_DB"] = str(Path(tempfile.mkdtemp()) / "t.db")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import main
from fastapi.testclient import TestClient

main.init_db()
c = TestClient(main.app)

STUDY = {"id": "st-test", "name": "Test", "status": "open",
         "scale": {"points": 5, "labels": ["1", "2", "3", "4", "5"]},
         "demographics": [{"id": "pol", "label": "Pol", "options": ["M", "Ž"]}],
         "constructs": [{"code": "A", "name": "A", "role": "predictor", "items": ["a1", "a2"]}],
         "awareness": {"enabled": True, "recall": [{"cue": "Voda", "answers": ["Aqua"]}], "recognition": [{"name": "Aqua", "sponsor": True}, {"name": "X", "sponsor": False}]},
         "touchpoints": ["Majica"], "paths": []}

def auth():
    t = c.post("/api/login", json={"password": "test-lozinka"}).json()["token"]
    return {"X-Admin-Token": t}

def test_health():
    assert c.get("/api/health").json()["app"] == "mnjenje"

def test_login_wrong_and_unauth():
    assert c.post("/api/login", json={"password": "pogresna"}).status_code == 401
    assert c.get("/api/studies").status_code == 401
    assert c.get("/api/studies", headers={"X-Admin-Token": "123.abc"}).status_code == 401

def test_crud_and_public_flow():
    h = auth()
    assert c.put("/api/studies/st-test", json=STUDY, headers=h).status_code == 200
    assert [s["id"] for s in c.get("/api/studies", headers=h).json()] == ["st-test"]
    pub = c.get("/api/public/studies/st-test").json()
    assert pub["awareness"]["recall"][0]["answers"] == []          # tačni odgovori skriveni
    assert "sponsor" not in pub["awareness"]["recognition"][0]     # oznake sponzora skrivene
    assert "paths" not in pub
    r = c.post("/api/public/studies/st-test/responses", json={"items": {"A_1": 4, "A_2": 9, "B_1": 3, "A_3": 2}, "demo": {"pol": "M"}, "recall": ["aqua", "extra"], "recognition": [0, 5, -1], "touchpoints": [0, 3], "durationSec": 120})
    assert r.status_code == 200
    resp = c.get("/api/studies/st-test/responses", headers=h).json()
    assert len(resp) == 1
    x = resp[0]
    assert x["items"] == {"A_1": 4}          # vrednost van skale i nepostojeće stavke odbačene
    assert x["recognition"] == [0] and x["touchpoints"] == [0] and x["recall"] == ["aqua"]
    assert x["demo"] == {"pol": "M"}

def test_invalid_demo_value_dropped():
    r = c.post("/api/public/studies/st-test/responses", json={"items": {}, "demo": {"pol": "<script>"}})
    assert r.status_code == 200

def test_closed_study_rejects():
    h = auth(); s = dict(STUDY, status="closed")
    c.put("/api/studies/st-test", json=s, headers=h)
    assert c.post("/api/public/studies/st-test/responses", json={"items": {}}).status_code == 403
    c.put("/api/studies/st-test", json=STUDY, headers=h)

def test_bulk_and_delete():
    h = auth()
    n0 = len(c.get("/api/studies/st-test/responses", headers=h).json())
    assert c.post("/api/studies/st-test/responses/bulk", json={"responses": [{"items": {"A_1": 1, "A_2": 2}}, {"id": "r-x", "items": {}}]}, headers=h).json()["inserted"] == 2
    assert len(c.get("/api/studies/st-test/responses", headers=h).json()) == n0 + 2
    assert c.delete("/api/studies/st-test/responses/r-x", headers=h).status_code == 204
    assert len(c.get("/api/studies/st-test/responses", headers=h).json()) == n0 + 1

def test_payload_limit_and_404():
    assert c.post("/api/public/studies/st-test/responses", content=b"x" * (300 * 1024)).status_code == 413
    assert c.get("/api/public/studies/nema").status_code == 404
    assert c.get("/s/st-test", follow_redirects=False).headers["location"] == "/#anketa-st-test"
    assert c.get("/").status_code == 200 and b"Mnjenje" in c.get("/").content

def test_delete_study_cascades():
    h = auth()
    assert c.delete("/api/studies/st-test", headers=h).status_code == 204
    assert c.get("/api/studies/st-test/responses", headers=h).json() == []

def test_attention_check_stored_only_when_enabled():
    h = auth()
    st = dict(STUDY, id="st-attn", quality={"attention": True, "minSec": 60})
    c.put("/api/studies/st-attn", json=st, headers=h)
    assert c.get("/api/public/studies/st-attn").json()["quality"] == {"attention": True}
    c.post("/api/public/studies/st-attn/responses", json={"items": {"A_1": 2, "A_2": 2}, "attn": 3})
    c.post("/api/public/studies/st-attn/responses", json={"items": {"A_1": 2, "A_2": 2}, "attn": 99})
    got = c.get("/api/studies/st-attn/responses", headers=h).json()
    assert sorted(str(r.get("attn")) for r in got) == ["3", "None"]

def test_client_link():
    h = auth()
    c.put("/api/studies/st-cl", json=dict(STUDY, id="st-cl", description="interno"), headers=h)
    c.post("/api/public/studies/st-cl/responses", json={"items": {"A_1": 4, "A_2": 5}})
    assert c.post("/api/studies/st-cl/share").status_code == 401          # samo istraživač pravi link
    tok = c.post("/api/studies/st-cl/share", headers=h).json()["token"]
    assert c.post("/api/studies/st-cl/share", headers=h).json()["token"] == tok   # isti link pri ponovnom pozivu
    v = c.get(f"/api/client/{tok}").json()
    assert v["study"]["id"] == "st-cl" and "share" not in v["study"] and "description" not in v["study"]
    assert len(v["responses"]) == 1 and "createdAt" not in v["responses"][0]
    c.put("/api/studies/st-cl", json=dict(STUDY, id="st-cl"), headers=h)       # čuvanje upitnika ne briše link
    assert c.get(f"/api/client/{tok}").status_code == 200
    assert c.get("/k/" + tok, follow_redirects=False).headers["location"] == f"/#klijent-{tok}"
    assert c.delete("/api/studies/st-cl/share", headers=h).status_code == 204
    assert c.get(f"/api/client/{tok}").status_code == 404
    assert c.get("/api/client/nepostojeci-token").status_code == 404
