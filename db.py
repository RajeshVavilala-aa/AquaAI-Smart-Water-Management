"""
db.py – Thread-safe JSON datastore for AquaAI.
Persists Hyderabad study localities, monthly hydrology metrics,
citizen reports, and recent ML prediction logs atomically to disk.
"""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import threading

DATA_DIR = Path(__file__).parent / "data"
STORE_PATH = DATA_DIR / "aquaai_store.json"
_LOCK = threading.RLock()

SEED_LOCALITIES = [
    {"id": 1, "name": "Gachibowli", "lat": 17.4401, "lng": 78.3489, "risk": "moderate", "gw": 28.4,
     "zone": "IT Corridor", "demand_mld": 142.0, "supply_mld": 128.0,
     "solution": "Community rainwater harvesting for apartment clusters."},
    {"id": 2, "name": "Madhapur", "lat": 17.4486, "lng": 78.3908, "risk": "high", "gw": 34.1,
     "zone": "West Core", "demand_mld": 168.0, "supply_mld": 132.0,
     "solution": "Groundwater recharge pits and tanker-demand scheduling."},
    {"id": 3, "name": "Kondapur", "lat": 17.4600, "lng": 78.3640, "risk": "moderate", "gw": 30.2,
     "zone": "West Growth", "demand_mld": 136.0, "supply_mld": 124.0,
     "solution": "Greywater recycling in large residential complexes."},
    {"id": 4, "name": "Narsingi", "lat": 17.3920, "lng": 78.3570, "risk": "low", "gw": 21.3,
     "zone": "Outer West", "demand_mld": 78.0, "supply_mld": 86.0,
     "solution": "Maintain recharge structures and monitor borewell use."},
    {"id": 5, "name": "Quthbullapur", "lat": 17.5030, "lng": 78.4480, "risk": "high", "gw": 36.8,
     "zone": "North Industrial", "demand_mld": 158.0, "supply_mld": 121.0,
     "solution": "Pipeline leak audits and lake-bed recharge restoration."},
    {"id": 6, "name": "Malkajgiri", "lat": 17.4500, "lng": 78.5260, "risk": "moderate", "gw": 27.9,
     "zone": "North-East", "demand_mld": 124.0, "supply_mld": 118.0,
     "solution": "Smart distribution valves to balance supply across zones."},
    {"id": 7, "name": "Uppal", "lat": 17.4058, "lng": 78.5591, "risk": "high", "gw": 33.5,
     "zone": "East Corridor", "demand_mld": 151.0, "supply_mld": 119.0,
     "solution": "AI-based leakage detection and rooftop harvesting drives."},
    {"id": 8, "name": "Bachupally", "lat": 17.5440, "lng": 78.3670, "risk": "moderate", "gw": 29.7,
     "zone": "North-West", "demand_mld": 112.0, "supply_mld": 105.0,
     "solution": "Wastewater recycling for gardens and construction use."},
    {"id": 9, "name": "Serilingampally", "lat": 17.4830, "lng": 78.3160, "risk": "low", "gw": 22.6,
     "zone": "West Peri-Urban", "demand_mld": 96.0, "supply_mld": 102.0,
     "solution": "Lake restoration and continued recharge monitoring."},
    {"id": 10, "name": "Shamshabad", "lat": 17.2403, "lng": 78.4294, "risk": "low", "gw": 20.4,
     "zone": "South Peri-Urban", "demand_mld": 68.0, "supply_mld": 79.0,
     "solution": "Smart irrigation to protect groundwater in peri-urban farms."},
]

MONTHLY_SERIES = {
    "months": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "gw": {
        "high": [33, 34, 35, 36, 37, 36, 34, 32, 31, 32, 33, 34],
        "moderate": [27, 28, 28, 29, 30, 29, 27, 26, 25, 26, 27, 28],
        "low": [21, 22, 22, 23, 23, 22, 21, 20, 19, 20, 21, 21],
    },
    "rain": [3, 12, 18, 26, 41, 108, 164, 144, 160, 100, 24, 6],
    "rainNormal": [6, 10, 14, 27, 38, 98, 165, 152, 150, 100, 30, 8],
    "consumption": {
        "labels": ["Domestic", "Commercial", "Industrial", "Irrigation", "Public use"],
        "data": [48, 18, 14, 12, 8],
    },
    "demand": [1380, 1400, 1450, 1500, 1560, 1520, 1450, 1440, 1420, 1430, 1400, 1390],
    "supply": [1290, 1280, 1270, 1260, 1240, 1300, 1350, 1360, 1350, 1330, 1310, 1300],
}


def _seed_store() -> dict:
    now = datetime.now(timezone.utc)
    return {
        "localities": SEED_LOCALITIES,
        "reports": [
            {
                "id": 2,
                "name": "Ananya Reddy",
                "locality": "Madhapur",
                "category": "Borewell drying",
                "description": "Community borewell yield dropped sharply over the past 10 days; tanker frequency doubled for 40 apartments.",
                "image": "",
                "status": "Under Review",
                "created_at": (now - timedelta(hours=5)).isoformat(),
            },
            {
                "id": 1,
                "name": "Karthik Rao",
                "locality": "Quthbullapur",
                "category": "Pipeline leakage",
                "description": "Continuous water seepage near main distribution valve on Phase-2 road causing low pressure downstream.",
                "image": "",
                "status": "Open",
                "created_at": (now - timedelta(days=1)).isoformat(),
            },
        ],
        "predictions": [],
        "next_report_id": 3,
        "next_prediction_id": 1,
    }


def _write_store(store: dict) -> None:
    STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = STORE_PATH.with_suffix(".tmp")
    tmp_path.write_text(json.dumps(store, indent=2), encoding="utf-8")
    os.replace(tmp_path, STORE_PATH)


def _read_store() -> dict:
    with _LOCK:
        if not STORE_PATH.exists():
            store = _seed_store()
            _write_store(store)
            return store
        return json.loads(STORE_PATH.read_text(encoding="utf-8"))


def init_db() -> None:
    with _LOCK:
        if not STORE_PATH.exists():
            _write_store(_seed_store())


def list_localities(query: str = "", risk: str = "all") -> list[dict]:
    store = _read_store()
    counts = {}
    for rep in store["reports"]:
        counts[rep["locality"]] = counts.get(rep["locality"], 0) + 1

    result = []
    q = query.strip().lower()
    for loc in store["localities"]:
        if q and q not in loc["name"].lower() and q not in loc["zone"].lower():
            continue
        if risk and risk != "all" and loc["risk"] != risk:
            continue
        item = dict(loc)
        item["report_count"] = counts.get(loc["name"], 0)
        result.append(item)
    return result


def get_locality(name: str) -> dict | None:
    store = _read_store()
    for loc in store["localities"]:
        if loc["name"] == name:
            return dict(loc)
    return None


def list_reports(category: str = "all") -> list[dict]:
    store = _read_store()
    reports = store["reports"]
    if category and category != "all":
        reports = [r for r in reports if r["category"] == category]
    return sorted(reports, key=lambda r: r["id"], reverse=True)


def create_report(name: str, locality: str, category: str, description: str, image: str = "") -> dict:
    with _LOCK:
        store = _read_store()
        rid = store["next_report_id"]
        store["next_report_id"] += 1
        report = {
            "id": rid,
            "name": name,
            "locality": locality,
            "category": category,
            "description": description,
            "image": image,
            "status": "Open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        store["reports"].insert(0, report)
        _write_store(store)
        return report


def update_report_status(report_id: int, status: str) -> dict | None:
    with _LOCK:
        store = _read_store()
        for rep in store["reports"]:
            if rep["id"] == report_id:
                rep["status"] = status
                _write_store(store)
                return dict(rep)
    return None


def delete_report(report_id: int) -> bool:
    with _LOCK:
        store = _read_store()
        before = len(store["reports"])
        store["reports"] = [r for r in store["reports"] if r["id"] != report_id]
        if len(store["reports"]) < before:
            _write_store(store)
            return True
    return False


def clear_reports() -> int:
    with _LOCK:
        store = _read_store()
        count = len(store["reports"])
        store["reports"] = []
        _write_store(store)
        return count


def log_prediction(
    locality: str,
    rainfall: str,
    groundwater: float,
    consumption: float,
    growth: str,
    score: int,
    level: str,
    confidence: float,
) -> dict:
    with _LOCK:
        store = _read_store()
        pid = store["next_prediction_id"]
        store["next_prediction_id"] += 1
        entry = {
            "id": pid,
            "locality": locality,
            "rainfall": rainfall,
            "groundwater": groundwater,
            "consumption": consumption,
            "growth": growth,
            "score": score,
            "level": level,
            "confidence": confidence,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        store["predictions"].insert(0, entry)
        store["predictions"] = store["predictions"][:30]
        _write_store(store)
        return entry


def list_predictions(limit: int = 6) -> list[dict]:
    store = _read_store()
    return store["predictions"][:limit]
