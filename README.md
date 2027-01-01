# CampusGate — Multi-Camera Vehicle Identification & Entry Auditing

CampusGate is a real-time campus vehicle-entry auditing platform built on existing CCTV/RTSP infrastructure for **Madhav Institute of Technology & Science (MITS), Gwalior**. An isolated vision worker detects vehicles and license plates (YOLOv11 + character recognition + EasyOCR), reconciles observations across cameras via Redis and PostgreSQL, verifies plates against an authorized-vehicle registry, and serves an installable React PWA dashboard plus a dedicated Guard Desk.

- **Live App:** https://campusgate-mits.vercel.app
- **Design Blueprint:** [Docs/project_blueprint.md](Docs/project_blueprint.md)
- **System Audit:** [Docs/system_improvements.md](Docs/system_improvements.md)

Core principle: *identify what the system can verify, preserve what it cannot, and route uncertain cases for human review.*

---

## Architecture

```text
RTSP Cameras / MediaMTX ──► vision-worker (CameraManager + shared VisionEngine)
                                  │  (YOLOv11 + char_detector + EasyOCR / ONNX)
                                  ├──► Redis (live detections cache + Pub/Sub)
                                  └──► PostgreSQL 16 (observations, readings, entry events)
                                                │
                                                ▼
                               FastAPI Backend (backend/main.py) ──► React 19 PWA (Vercel)
                                                ▲
                                                └── WS /ws/live-feed + MJPEG proxy
```

| Component | Stack | Location |
|---|---|---|
| API server | FastAPI, SQLAlchemy, PyJWT, Redis | `backend/` |
| Multi-camera vision worker | OOP `CameraManager`, shared `VisionEngine` (YOLOv11, `char_detector`, EasyOCR, optional ONNX Runtime) | `backend/ingestion/`, `backend/vision/` |
| Frontend PWA | React 19, Vite, Recharts, Service Worker, Web Manifest | `frontend/` |
| Database & Cache | PostgreSQL 16 (SQLite dev fallback), Redis 7 | `docker-compose.prod.yml` |
| RTSP Relay (optional) | MediaMTX + FFmpeg | `mediamtx` service |
| ML Training & ONNX Export | Ultralytics YOLO | `ml_training/`, `scripts/export_onnx.py` |

### Key Platform Features
- **OOP Multi-Camera Engine (`CameraManager`)** — Lightweight `CameraNode` instances share a single `VisionEngine` singleton in RAM, scheduled via fair round-robin with exponential reconnect backoff (`2s → 60s`).
- **Live Redis Delivery & Noise Filtering** — Vision worker publishes filtered, near-duplicate-collapsed plate reads to Redis (`cache:camera_detections:{id}`) and emits `ENTRY_EVENT` over Redis Pub/Sub (`campusgate:events`) with 60-second deduplication into `vehicle_entry_events`.
- **ONNX CPU Acceleration (Free)** — Automatically uses exported `.onnx` weights via `onnxruntime` when available, falling back cleanly to `.pt`.
- **Security & Alerts + Admin Cleanup** — Filter by status tab, camera, search query, or date range; admins can preview (`dry_run=true`) and clear accumulated logs by date (`DELETE /api/entries/by-date`).
- **Guard Desk & Live Cameras** — Per-gate filtered recent detections synced with live MJPEG streams, manual plate verification, barrier controls, and 1-day visitor passes.
- **Installable PWA & SEO** — Offline app shell (`sw.js`), `manifest.webmanifest`, in-app install prompt (`InstallPrompt.jsx`), Open Graph / Twitter metadata, JSON-LD `WebApplication` schema, `robots.txt`, and `sitemap.xml`.

---

## Quickstart (Local Development)

### 1. Prerequisites
- Python 3.11+ with `pip` (or Conda)
- Node.js 18+ with `npm`
- Docker (for PostgreSQL & Redis), or run with automatic SQLite/in-memory fallbacks

### 2. Database & Redis
```powershell
Copy-Item .env.example .env
docker compose up -d
```

### 3. Backend
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m backend.seed_data   # cameras, topology, authorized vehicles
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```
- Swagger API Docs: http://localhost:8000/docs
- Health Check: http://localhost:8000/health

### 4. Frontend (React PWA)
```powershell
cd frontend
npm install
npm run dev
```
Production build:
```powershell
npm --prefix frontend run build
```

### 5. End-to-End Demo & Webcam Tester
```powershell
python backend/run_demo.py
python test_webcam.py --cam 0 --conf 0.35 --ocr
```

---

## Production Deployment (Azure VM + Vercel)

- **Frontend:** Auto-deploys from `main` to Vercel (`https://campusgate-mits.vercel.app`).
- **Backend & Vision Worker:** Run via `docker-compose.prod.yml` (`postgres`, `redis`, `backend`, `vision-worker`, `frontend`, plus local `mediamtx` RTSP relay).

Update & rebuild on the VM (preserving your local `mediamtx` service entry in `docker-compose.prod.yml`):
```bash
git stash && git pull origin main && git stash pop
docker compose -f docker-compose.prod.yml up -d --build backend vision-worker frontend
```

### Optional: Export Weights to ONNX (Faster Free CPU Inference)
```bash
docker exec campusgate-vision-worker sh -c "pip install -q onnx && python scripts/export_onnx.py"
docker compose -f docker-compose.prod.yml restart vision-worker
```

### Streaming a Test Video into MediaMTX (Clean Keyframes)
```bash
ffmpeg -re -stream_loop -1 -i test_videos/<video>.mp4 \
  -an -c:v libx264 -preset ultrafast -tune zerolatency -g 25 -keyint_min 25 \
  -rtsp_transport tcp -f rtsp rtsp://127.0.0.1:8554/campusgate
```

---

## API Reference

| Method & Path | Description |
|---|---|
| `GET /api/cameras`, `POST /api/cameras` | List / register cameras |
| `GET /api/cameras/{id}/detections` | Live detections (in-memory → Redis → Postgres fallback) |
| `GET /api/cameras/{id}/stream` | Proxied live MJPEG stream (`?token=` supported) |
| `GET /api/cameras/stream-token` | Issue short-lived signed JWT for `<img>` streams |
| `GET /api/cameras/telemetry` | Camera node health, observation counts & pipeline metadata |
| `GET /api/cameras/topology`, `POST /api/cameras/topology` | Route graph + travel-time windows |
| `GET /api/authorized`, `POST /api/authorized` | Authorized-vehicle registry |
| `GET /api/authorized/check/{plate}` | Authorization lookup for one plate |
| `GET /api/entries` | Entry events (filters: status, camera, auth state) |
| `GET /api/entries/summary` | Redis-cached audit summary counts |
| `GET /api/entries/analytics` | Live flow, occupancy, corridor & gate load analytics |
| `DELETE /api/entries/by-date` | Admin-only preview (`dry_run=true`) or cleanup by date range |
| `GET /api/entries/reviews` | Pending operator-review cases |
| `POST /api/entries/reviews/{id}/resolve` | Resolve a review case |
| `GET /api/entries/handoffs` | Recent cross-camera handoff events |
| `POST /api/entries/handoffs/expire` | Expire stale handoffs to review |
| `POST /api/vision/scan-frame`, `POST /api/vision/scan-video` | Direct frame / video ANPR scan endpoints |
| `WS /ws/live-feed` | Live WebSocket event stream (backed by Redis Pub/Sub) |
| `GET /health` | Health check |

Full request/response schemas are available at `/docs`.

---

## Key Configuration

See `.env.example` for all options:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql://campusgate:…@localhost:5433/campusgate_db` | Primary PostgreSQL DSN |
| `FALLBACK_SQLITE_URL` | `sqlite:///./campusgate.db` | Local SQLite fallback |
| `REDIS_URL` | `redis://localhost:6379/0` | Redis cache + Pub/Sub |
| `ENABLE_IN_PROCESS_ANPR` | `true` (`false` on prod API) | Disable duplicate AI inside API container |
| `MULTI_RUNNER_MODE` | `shared` | `shared` (`CameraManager`) or `process` (multi-PID) |
| `WORKER_TARGET_FPS` | `3.0` | Target scan rate per camera |
| `VISION_WEIGHTS_PATH` | `backend/vision/weights/best.pt` | Primary detector weights (auto-prefers `.onnx`) |
| `DETECTION_CONF_THRESHOLD` | `0.35` | Min YOLO detection confidence |
| `PLATE_QUALITY_MIN_SCORE` | `0.40` | Min plate-crop quality score for OCR |

---

## Repository Layout

```text
├── backend/
│   ├── main.py               # FastAPI app, lifespan, routers, /ws/live-feed
│   ├── api/                  # auth, cameras, authorized, entries, vision
│   ├── core/                 # config (+ ONNX resolver), database, cache, ws_manager
│   ├── models/               # SQLAlchemy models
│   ├── schemas/              # Pydantic schemas
│   ├── vision/               # YOLOv11, char_detector, EasyOCR, tracker, quality gate
│   ├── ingestion/            # camera_manager, multi_runner, grabber, stream_worker
│   └── reconciliation/       # cross-camera handoff engine & sweeper
├── frontend/
│   ├── index.html            # SEO metadata, Open Graph, JSON-LD, PWA links
│   ├── public/               # icons, logos, manifest.webmanifest, sw.js, robots.txt, sitemap.xml
│   └── src/
│       ├── components/       # Dashboard, GuardStation, LiveMonitoring, Events, Analytics, Infrastructure, Developer, Settings, Preloader, InstallPrompt
│       └── services/api.js   # API & WebSocket client
├── ml_training/              # dataset prep, training, eval, export scripts
├── scripts/export_onnx.py    # one-time `.pt` -> `.onnx` exporter
├── tests/                    # snapshot/OCR regression tests
├── Docs/                     # blueprint, performance report, system improvements
├── docker-compose.yml        # local Postgres
├── docker-compose.prod.yml   # production stack
└── requirements*.txt         # dev & prod Python deps
```

## License

MIT — see [LICENSE](LICENSE).
