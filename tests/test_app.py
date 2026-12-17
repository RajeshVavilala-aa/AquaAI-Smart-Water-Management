import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import app as aqua_app
import db
import ml_model


class AquaBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp_dir = tempfile.TemporaryDirectory()
        db.STORE_PATH = Path(cls._tmp_dir.name) / "aquaai_store.json"
        db.init_db()
        ml_model.load_model_bundle()

        cls.server = aqua_app.ThreadingHTTPServer(("127.0.0.1", 0), aqua_app.AquaHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls._tmp_dir.cleanup()

    def _req(self, method: str, path: str, payload=None):
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        req = Request(f"http://127.0.0.1:{self.port}{path}", data=data, method=method, headers=headers)
        try:
            with urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def test_health_and_localities(self):
        status, body = self._req("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        self.assertGreater(body["model"]["regressor_r2"], 0.85)

        s2, lbody = self._req("GET", "/api/localities?risk=high")
        self.assertEqual(s2, 200)
        self.assertEqual(len(lbody["localities"]), 3)
        self.assertTrue(all(l["risk"] == "high" for l in lbody["localities"]))

    def test_dashboard_and_ml_prediction(self):
        s, dash = self._req("GET", "/api/dashboard")
        self.assertEqual(s, 200)
        self.assertEqual(dash["kpis"]["total_localities"], 10)
        self.assertEqual(len(dash["series"]["months"]), 12)

        ps, pred = self._req("POST", "/api/predict", {
            "locality": "Madhapur",
            "rainfall": "deficient",
            "groundwater": 38.0,
            "consumption": 190,
            "growth": "high",
        })
        self.assertEqual(ps, 200)
        self.assertEqual(pred["level"], "high")
        self.assertGreaterEqual(pred["score"], 60)
        self.assertEqual(len(pred["factors"]), 5)
        self.assertGreaterEqual(len(pred["recommendations"]), 3)

        hs, hist = self._req("GET", "/api/predictions")
        self.assertEqual(hs, 200)
        self.assertGreaterEqual(len(hist["predictions"]), 1)

    def test_reports_crud(self):
        s0, initial = self._req("GET", "/api/reports")
        self.assertEqual(s0, 200)
        self.assertGreaterEqual(len(initial["reports"]), 2)

        sc, created = self._req("POST", "/api/reports", {
            "name": "Priya Sharma",
            "locality": "Uppal",
            "category": "Low water pressure",
            "description": "Very low municipal supply pressure since Monday morning in Sector 3.",
        })
        self.assertEqual(sc, 201)
        rid = created["report"]["id"]

        sp, patched = self._req("PATCH", f"/api/reports/{rid}", {"status": "Resolved"})
        self.assertEqual(sp, 200)
        self.assertEqual(patched["report"]["status"], "Resolved")

        sd, deleted = self._req("DELETE", f"/api/reports/{rid}")
        self.assertEqual(sd, 200)
        self.assertEqual(deleted["deleted"], rid)


if __name__ == "__main__":
    unittest.main()
