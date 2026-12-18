from flask import Flask, jsonify   # imports first

app = Flask(__name__)              # <-- HERE, no indentation

@app.route("/")                    # routes come after
def home():
    return jsonify({"status": "ok"})

if __name__ == "__main__":         # only for local runs, Vercel ignores this
    app.run(debug=True)
"""
app.py – Full-stack HTTP server for AquaAI (Smart Water Intelligence Platform).
Uses Python's ThreadingHTTPServer so it runs cleanly without native DLL dependencies,
serving both the static multi-page website and all REST + ML prediction APIs.
"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import db
import ml_model

BASE_DIR = Path(__file__).parent.resolve()
ALLOWED_RAINFALL = {"deficient", "normal", "excess"}
ALLOWED_GROWTH = {"low", "medium", "high"}
ALLOWED_CATEGORIES = {
    "No water supply",
    "Low water pressure",
    "Borewell drying",
    "Pipeline leakage",
    "Water contamination",
}
ALLOWED_STATUSES = {"Open", "Under Review", "Resolved"}

mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("image/jpeg", ".jpg")
mimetypes.add_type("image/png", ".png")
mimetypes.add_type("image/svg+xml", ".svg")


def _build_recommendations(loc: dict, rainfall: str, groundwater: float, consumption: float, growth: str) -> list[str]:
    tips = [loc["solution"]]
    if rainfall == "deficient":
        tips.append("Prioritise rooftop rainwater harvesting and storage before the next monsoon.")
    if groundwater > 30:
        tips.append("Reduce borewell extraction and construct groundwater recharge pits.")
    if consumption > 150:
        tips.append("Run a household leakage audit and install low-flow aerators.")
    if growth == "high":
        tips.append("Plan greywater recycling and zonal distribution balancing for new demand.")
    if len(tips) < 3:
        tips.append("Maintain monthly piezometer monitoring and community conservation habits.")
    return tips


def handle_api_request(method: str, path: str, query: dict, body: dict | None):
    if method == "GET" and path == "/api/health":
        bundle = ml_model.load_model_bundle()
        return 200, {
            "status": "ok",
            "database": "json-store",
            "model": bundle["metrics"],
        }

    if method == "GET" and path == "/api/localities":
        q = (query.get("q") or [""])[0]
        risk = (query.get("risk") or ["all"])[0]
        return 200, {"localities": db.list_localities(query=q, risk=risk)}

    if method == "GET" and path == "/api/dashboard":
        localities = db.list_localities()
        reports = db.list_reports()
        total_demand = sum(l["demand_mld"] for l in localities)
        total_supply = sum(l["supply_mld"] for l in localities)
        avg_gw = round(sum(l["gw"] for l in localities) / max(1, len(localities)), 1)
        high_count = sum(1 for l in localities if l["risk"] == "high")

        rain_total = sum(db.MONTHLY_SERIES["rain"])
        rain_normal = sum(db.MONTHLY_SERIES["rainNormal"])
        rain_delta = round(((rain_total - rain_normal) / rain_normal) * 100)
        demand_ratio = round((total_demand / max(1.0, total_supply)) * 100)

        bundle = ml_model.load_model_bundle()
        return 200, {
            "kpis": {
                "total_localities": len(localities),
                "high_risk": high_count,
                "avg_groundwater": avg_gw,
                "rainfall_delta_pct": rain_delta,
                "demand_supply_ratio_pct": demand_ratio,
                "total_reports": len(reports),
                "open_reports": sum(1 for r in reports if r["status"] != "Resolved"),
            },
            "localities": localities,
            "series": db.MONTHLY_SERIES,
            "model": bundle["metrics"],
        }

    if method == "POST" and path == "/api/predict":
        data = body or {}
        locality_name = str(data.get("locality", "")).strip()
        rainfall = str(data.get("rainfall", "")).strip().lower()
        growth = str(data.get("growth", "")).strip().lower()

        try:
            groundwater = float(data.get("groundwater"))
            consumption = float(data.get("consumption"))
        except (TypeError, ValueError):
            return 400, {"error": "Groundwater depth and water consumption must be numeric."}

        loc = db.get_locality(locality_name)
        if not loc:
            return 400, {"error": "Please select a valid Hyderabad locality."}
        if rainfall not in ALLOWED_RAINFALL:
            return 400, {"error": "Rainfall must be deficient, normal, or excess."}
        if not (5 <= groundwater <= 60):
            return 400, {"error": "Groundwater depth must be between 5 and 60 m."}
        if not (50 <= consumption <= 400):
            return 400, {"error": "Water consumption must be between 50 and 400 LPCD."}
        if growth not in ALLOWED_GROWTH:
            return 400, {"error": "Population growth must be low, medium, or high."}

        result = ml_model.predict_water_risk(
            groundwater=groundwater,
            rainfall=rainfall,
            consumption=consumption,
            growth=growth,
            locality_baseline=loc["risk"],
        )
        recommendations = _build_recommendations(loc, rainfall, groundwater, consumption, growth)
        saved = db.log_prediction(
            locality=locality_name,
            rainfall=rainfall,
            groundwater=groundwater,
            consumption=consumption,
            growth=growth,
            score=result["score"],
            level=result["level"],
            confidence=result["confidence"],
        )
        return 200, {
            **result,
            "locality": loc,
            "recommendations": recommendations,
            "prediction_id": saved["id"],
            "created_at": saved["created_at"],
        }

    if method == "GET" and path == "/api/predictions":
        return 200, {"predictions": db.list_predictions(limit=6)}

    if method == "GET" and path == "/api/reports":
        category = (query.get("category") or ["all"])[0]
        return 200, {"reports": db.list_reports(category=category)}

    if method == "POST" and path == "/api/reports":
        data = body or {}
        name = str(data.get("name", "")).strip()
        locality = str(data.get("locality", "")).strip()
        category = str(data.get("category", "")).strip()
        description = str(data.get("description", "")).strip()
        image = str(data.get("image", "") or "").strip()

        if len(name) < 2:
            return 400, {"error": "Citizen name must be at least 2 characters."}
        if not db.get_locality(locality):
            return 400, {"error": "Choose a valid Hyderabad locality."}
        if category not in ALLOWED_CATEGORIES:
            return 400, {"error": "Choose a valid problem category."}
        if len(description) < 15:
            return 400, {"error": "Description must be at least 15 characters."}
        if image and (not image.startswith("data:image/") or len(image) > 460_000):
            return 400, {"error": "Uploaded image is invalid or exceeds size limit."}

        report = db.create_report(name, locality, category, description, image)
        return 201, {"report": report}

    if path.startswith("/api/reports/") and path.count("/") == 3:
        raw_id = path.rsplit("/", 1)[-1]
        if not raw_id.isdigit():
            return 400, {"error": "Invalid report ID."}
        rid = int(raw_id)
        if method == "PATCH":
            status = str((body or {}).get("status", "")).strip()
            if status not in ALLOWED_STATUSES:
                return 400, {"error": "Invalid status value."}
            updated = db.update_report_status(rid, status)
            if not updated:
                return 404, {"error": "Report not found."}
            return 200, {"report": updated}
        if method == "DELETE":
            if not db.delete_report(rid):
                return 404, {"error": "Report not found."}
            return 200, {"deleted": rid}

    if method == "DELETE" and path == "/api/reports":
        return 200, {"cleared": db.clear_reports()}

    return 404, {"error": "Endpoint not found."}


class AquaHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        return  # Keep console clean

    def _send_bytes(self, status: int, content_type: str, data: bytes, extra_headers: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Connection", "close")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        view = memoryview(data)
        chunk = 65536
        for i in range(0, len(data), chunk):
            self.wfile.write(view[i:i + chunk])
        self.wfile.flush()

    def _send_json(self, status: int, payload: dict):
        raw = json.dumps(payload).encode("utf-8")
        self._send_bytes(status, "application/json; charset=utf-8", raw, {"Cache-Control": "no-store"})

    def _read_json_body(self) -> dict | None:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 1_000_000))
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return None

    def _serve_file(self, rel_path: str):
        clean = "index.html" if rel_path in ("", "/") else rel_path.lstrip("/")
        if clean.startswith("api/") or clean.endswith((".py", ".pkl", ".json", ".md")) or clean.startswith(("data/", "model/", "tests/")):
            self._send_json(404, {"error": "Not found"})
            return
        target = (BASE_DIR / clean).resolve()
        if not str(target).startswith(str(BASE_DIR)) or not target.is_file():
            self._send_json(404, {"error": "Not found"})
            return
        ctype, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self._send_bytes(200, ctype or "application/octet-stream", data, {"Cache-Control": "public, max-age=300"})

    def _dispatch(self, method: str):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            body = self._read_json_body() if method in ("POST", "PATCH", "PUT") else None
            if method in ("POST", "PATCH", "PUT") and body is None:
                self._send_json(400, {"error": "Invalid JSON body."})
                return
            status, payload = handle_api_request(method, parsed.path, parse_qs(parsed.query), body)
            self._send_json(status, payload)
        elif method == "GET":
            self._serve_file(parsed.path)
        else:
            self._send_json(405, {"error": "Method not allowed."})

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PATCH(self):
        self._dispatch("PATCH")

    def do_DELETE(self):
        self._dispatch("DELETE")


def run_server(host: str = "0.0.0.0", port: int | None = None):
    db.init_db()
    ml_model.load_model_bundle()
    listen_port = port or int(os.environ.get("PORT", "5050"))
    server = ThreadingHTTPServer((host, listen_port), AquaHandler)
    print(f"AquaAI server running at http://{host}:{listen_port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    run_server()
