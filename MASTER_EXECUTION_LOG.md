# TRIXUL Master Execution Log

This is the high-level master tracking document for the TRIXUL platform. It tracks verified engineering state across all stages and separates pragmatic MVP deliverables from Paper 2 research scope.

---

## Stage 1 & 2: The ETM Node & Central Brain (Status: Code Merged via PR #16 — Open Android Field Check Gate)

The foundational conductor terminal, telemetry pipeline, and PostGIS database orchestrator.

- [x] Lock in Django 4.2+, PostgreSQL, and PostGIS 9-table schema (`core`).
- [x] Build rugged ETM React Native UI (Expo SDK `~58.1.1`, React `19.3.0`, RN `0.88.1`, Node `v26.14.0`) with 2x2 thumb-steppers and `SelectField` modal dropdowns.
- [x] Integrate automated concession fare logic (Mahila Sanman Yojana 50%, Senior Citizens 75+ Free, Children Half Fare) and 45+11 = 56 capacity limits.
- [x] Implement 10-second GPS telemetry heartbeat (`POST /api/v1/telemetry/heartbeat/`).
- [x] Connect live PostgreSQL ticket logging, Cash/UPI shift summary (`GET /api/v1/ticketing/shift/<id>/summary/`), and Depot Shift Closure (`POST /api/v1/admin/shifts/<id>/close/`).
- [x] Implement offline dead-zone Batch Ingestion API (`POST /api/v1/sync/batch/`) and rugged Slide-to-SOS gesture.
- [x] Harden `EXPO_PUBLIC_API_BASE_URL` via `app.config.js` (`ETM-Interface/.gitignore` hardened for `/android/`, `/ios/`, keystores) and verify **28/28** endpoint tests in `Backend/scripts/test_all_endpoints.py`.
- [ ] **Open Verification Gate (Physical Android ETM Field Check):** Login -> live ticket -> airplane-mode offline queue -> reconnect `/api/v1/sync/batch/` -> 10s GPS heartbeat -> Slide-to-SOS.

---

## Stage 3: Admin Command Center (Status: Operational Closeout Complete — P0 Full Admin Auth, WebSockets & Stage 5 AI Panels Open)

The React `18.3.1` + Vite `6.4.6` web command center for depot managers.

- [x] Scaffold Admin Dashboard connected to verified live Django APIs (`fleet/`, `dispatch-options/`, `shifts/`, `reassign-bus/`, `close/`, `revenue/`, `incidents/`, `incidents/<id>/acknowledge/`, `incidents/<id>/resolve/`, `stops/`, `routes/create/`, `fare-controls/`).
- [x] Build Live Fleet Radar (CartoDB Dark Matter), Depot Revenue Cash/UPI split HUD, and Recharts 45-passenger threshold graph.
- [x] Add 1-Click Short-Trip Deployment UI, Instant Shift Dispatcher, Mid-Shift Bus Swap (`reassign-bus/`), Visual Route/Stop Builder, and 10% Midday Fare Control toggle.
- [x] Implement Incident State Machine (`OPEN -> ACKNOWLEDGED` via `acknowledge/` + `OPEN/ACKNOWLEDGED -> RESOLVED` via Admin JWT RBAC `PATCH /api/v1/admin/incidents/<id>/resolve/` and `IncidentCenter.jsx` `Resolve` button + `401`/`403` sign-in notice).
- [ ] **P0 Next PR:** Add Admin `Login` screen in `Admin-Dashboard/src/App.jsx`, lock ALL `/api/v1/admin/*` endpoints with Admin JWT RBAC, tighten explicit `None` claim handling in `Backend/core/authentication.py`, and ensure `POST /api/v1/admin/incidents/` keeps `Conductor` access for ETM `EmergencyAlertScreen.js`.
- [ ] **Open Gap:** Real-time WebSockets (Django Channels + Redis) — currently operates on 10-second HTTP polling (`useFleetData.js`); deferred until fleet scaling / Paper 2.
- [ ] **Open Gap (Stage 5 UI + Attribution):** Rule-Based Route Advisor cards wired to `Send to Dispatcher`, Corridor O/D Load view (`Live vs +1 hr` toggle), Bottleneck polyline overlays & surge pins on Leaflet Dark Matter (no chatbot), and `"ETA powered by Mappls"` attribution on Admin ETA/map panels.

---

## Stage 4: Public Passenger Platform — Swaym Yatri (Status: Active Next.js 15 PWA — `Expo-App/` Frozen/Archived)

The commuter-facing application locked to a **single primary client**: `Swaym-Yatri/` (**Next.js 15 + React 18 PWA**). `Swaym-Yatri/Expo-App/` is **FROZEN / ARCHIVED** (no further feature commits). TRIXUL green branding (`#1f6b43`) is locked.

- [x] Lock sanitized read-only `/api/v1/public/*` boundary (`stops/`, `routes/`, `routes/<id>/`, `buses/live/`, `buses/<id>/eta/`, `auth/*`) with 4-tier `crowd_status` (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57`).
- [x] Port Harsh's `4f2b2fc4` stacked search layout, `searchRequestRef` stale-response guard, non-blocking background `/eta/` loading, and arrival-sorted bus list + composite `${route_id}-${bus_id}` key fix in `Swaym-Yatri/components/TransitDashboard.jsx`.
- [ ] **(a) Switch to single-request `/eta/` payload + attribution:** `GET /api/v1/public/buses/<id>/eta/` now returns `upcoming_stops`, `congestion_ratio`/`congestion_scope`, and `attribution: "ETA powered by Mappls"` without requiring `?stop_id=`; update `TransitDashboard.jsx` to drop N-stop polling fan-out, render mandatory `"ETA powered by Mappls"` attribution when present, and auto-poll search `results`.
- [ ] Render the 4-tier `crowd_status` badge (`LOW`, `MODERATE`, `FULL`, `OVERLOAD`) cleanly on commuter bus cards.
- [ ] Install Leaflet and add interactive Live Map Tracking via `next/dynamic(..., { ssr: false })`.
- [ ] Build Digital Boarding Pass QR UI (locked offline-compatible payload) and Lost & Found UI (pending backend public endpoint contract).

---

## Stage 5: AI & Predictive Optimization (Status: 5.1 Implemented — 5.2–5.4 Lean MVP & Paper 2 Research Next)

### Lean Production MVP (Backend + Admin-Dashboard; `ETM-Interface/` remains telemetry/ticketing only)

- [x] Complete initial 3-way API shootout (`Backend/scripts/experiments/compare_apis.py` & `shootout_results.csv`, 2026-12-09 afternoon runs): Mappls `route_eta` beat TomTom `bus` and Ola Maps *(caveat: peak-hour/night runs and HTTP latency still need logging before Paper 2)*.
- [x] **5.1 Unified `ETAService` + Segment-Cached Mappls World `/v1/routes` Adapter (`Backend/core/eta_service.py`):** *"Traffic-modelled routing API + bus dwell calibration"* (`trafficBasis="estimated"`, `ETA_BUS_SPEED_FACTOR=1.15` uncalibrated pending field rides, `60s` dwell; NOT live probe traffic or DL ETA). Replaced legacy `route.mappls.com` GET paths with Mappls World `POST /v1/routes` (`X-Mappls-Key`, project `prj_wzs8xj7v9zqf` ₹0 Free Plan `50k/mo` UTC / `60 req/min`, paid cap OFF; legacy ₹997.92 wallet kept untouched for manual Paper 2 checks only). Features directed edge GPS snapping, `<=25`-stop overlapping multi-waypoint chunking, route-level L1 lock, L1/L2 `RouteSegmentTravelTime` operational overwrite cache (`900s` TTL / `21600s` max stale — never ML training data), UTC `ExternalApiUsage` budget (`200` dev / `1000` main), `X-RateLimit-Remaining` cooldown (`5` threshold on `60 req/min` window), zero-secret error logging, honest `congestion_scope` (`"leg" | "route" | null` — no fabricated per-leg typical durations), `"attribution": "ETA powered by Mappls"`, **9/9** mocked unit tests (`core.tests`), and **28/28** Neon `dev` endpoint checks passing. *(Commits live on `Jawwad`; `Dockerfile` + `entrypoint.sh` `100755` LF already auto-run `collectstatic` + `migrate --noinput` + `gunicorn --workers 1 --threads 4` on Render.)*
- [ ] **5.2 SQL Live Occupancy + Corridor O/D Matrix:** Exact PostgreSQL aggregation of active `Ticket` rows (45+11 = 56, 4 tiers) + `GROUP BY source_stop_id, dest_stop_id` historical Corridor O/D Matrix table for Admin Analytics (explicitly SQL, not ML).
- [ ] **5.3 Isolated Synthetic History + Demand Surge Forecaster + Bottleneck Scoring (`Backend/ai_engine/`):** Run `generate_synthetic_history` on **Neon `dev` ONLY** (isolated flag/schema so live demo totals are untouched) for 60–90 days of noisy MSRTC corridor logs. Train **XGBoost / LightGBM Demand Surge Forecaster** locally, deploy lean `.joblib` artifact (NO PyTorch on Render), and add speed-drop ratio **Bottleneck Detector** flagging recurring delay segments. *(Honesty note: synthetic training proves pipeline readiness, not real-world accuracy.)*
- [ ] **5.4 Deterministic Rule-Based Route Advisor (`Admin-Dashboard`):** Merge Surge + O/D load + Bottleneck delay into ranked action cards (`Signal`, `Impact`, `Action`, `Send to Dispatcher` -> pre-fills Shift Dispatcher with `AI suggested` tag; human confirms). Not a 5th ML model and not a chatbot.

### 5.5 Paper 2 / Research Track (Empirical Validation & Advanced Models)

- [ ] Upgrade ETA research prototype to Residual Cross-Network / BiLSTM decomposition ($\hat{T}_{\text{ETA}} = \sum \hat{t}_{\text{run}} + \sum \hat{t}_{\text{dwell}}$).
- [ ] Implement constrained-optimisation / Iterative Proportional Fitting (IPF) pass-holder & early-exit O/D reconstruction.
- [ ] Validate against external public transit datasets plus a real corridor Golden Test Set (including peak-hour/night Mappls vs Google latency & accuracy logs).
- [ ] Benchmark PostgreSQL spatial indexing (GiST vs BRIN across 500–5,000 simulated buses) and evaluate asymmetric ECDSA signed-QR verification.

---

## Stage 6: Cloud Production & Hardware Integration (Backlog)

- [ ] Upgrade real-time fleet push to Django Channels + Redis WebSockets (`asgi.py`) at scale.
- [ ] Integrate vibration/IMU-based Predictive Vehicle Maintenance from ETM telematics.
- [ ] Integrate Bluetooth ESC/POS thermal receipt printers and NFC/RFID contactless smart card scanners in `ETM-Interface/`.
- [ ] Harden multi-tenant SaaS schema/operator isolation for private operators alongside MSRTC.

---

## Academic Publishing Track (Parallel Goal)

- [ ] Finalize 4 research topics (2 AI/Data, 2 Systems/Security) with the project guide.
- [ ] Complete literature reviews (10–15 base papers per domain).
- [ ] Extract empirical benchmarks (Django/PostGIS latency, GiST vs BRIN scaling, Mappls vs Golden Test Set vs DECN ETA accuracy) directly from TRIXUL.
- [ ] Draft 6-page IEEE/Springer standard papers for 8th Semester submission.
