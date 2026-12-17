# AquaAI — Smart Water Intelligence Platform

Full-stack web application for monitoring urban water stress across Hyderabad, forecasting shortage risk with a trained Random Forest ensemble, and managing persistent citizen water reports.

## Architecture

- **`app.py`** — Multi-threaded Python HTTP server (`ThreadingHTTPServer`) serving the 8-page frontend and REST JSON APIs (`/api/health`, `/api/localities`, `/api/dashboard`, `/api/predict`, `/api/predictions`, `/api/reports`).
- **`ml_model.py`** — Pure-Python 45-tree Random Forest ensemble trained on 1,200 calibrated hydrological scenarios (`model/aqua_risk_model.pkl`), producing 0–100 risk scores, risk tiers, tree-consensus confidence, and feature attribution.
- **`db.py`** — Thread-safe atomic JSON datastore (`data/aquaai_store.json`) persisting localities, citizen reports, and prediction history.
- **Frontend (`index.html`, `dashboard.html`, `monitoring.html`, `prediction.html`, `solutions.html`, `calculator.html`, `reports.html`, `about.html`)** — Responsive light/dark UI with Chart.js telemetry, Leaflet + OpenStreetMap geospatial view, interactive water-saving calculator, and custom visual assets in `assets/images/`.

## Running Locally

```powershell
python app.py
```

Open `http://127.0.0.1:5050` in your browser.

## Running Tests

```powershell
python tests/test_app.py -v
```
