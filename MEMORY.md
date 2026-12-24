# TRIXUL Project Memory Scratchpad

## Current Focus & Status

- **Active Sprint:** Stage 3 closeout (`incidents/<id>/resolve/` Admin RBAC) & **Stage 5.1 (`ETAService` + Segment-Cached Mappls `route_eta`)** implemented on `Jawwad`; **P0 Next PR:** Full Admin Auth + ETM SOS role check
- **Target Components:** `Backend`, `Admin-Dashboard`, `ETM-Interface`, `Swaym-Yatri` (`Swaym-Yatri/Expo-App/` **FROZEN / ARCHIVED**)
- **Master Plan Source:** `MASTER_EXECUTION_LOG.md` (Synchronized)

---

## Sub-Product Execution Trackers

### 1. Backend (`Backend/`)

- [x] Single-app `core` architecture (`models.py`, `services.py`, `views.py`, `serializers.py`, `urls.py`) — "Fat Services, Thin Views".
- [x] Custom SimpleJWT authentication via `EmployeeJWTAuthentication` (`authentication.py`) keyed to `emp_id`.
- [x] PostgreSQL + PostGIS integration with GeoDjango spatial queries (`Distance()`, `ST_Distance_Sphere`).
- [x] Database migrations `0002_ticket_payment_method_incident.py`, `0003_farerule_discount_percentage.py`, and `0004_externalapiusage_incident_resolved_at_and_more.py` applied on Neon `dev`.
- [x] All REST POST endpoints validated strictly via DRF Serializers before service execution; idempotent seeding via `seed_trixul.py`.
- [x] Stage 1–3 operational endpoints live: `auth/login/`, `auth/refresh/`, `routes/<id>/`, `telemetry/heartbeat/`, `ticketing/issue/`, `sync/batch/`, `ticketing/shift/<id>/summary/`, `admin/fleet/`, `admin/dispatch-options/`, `admin/shifts/`, `admin/shifts/<id>/close/`, `admin/shifts/<id>/reassign-bus/`, `admin/revenue/`, `admin/incidents/`, `admin/incidents/<id>/acknowledge/`, `admin/incidents/<id>/resolve/` (Admin JWT RBAC), `admin/fare-controls/`, `admin/routes/`, `admin/routes/create/`, `admin/stops/`.
- [x] Read-only `/api/v1/public/*` Stage 4 boundary locked (`stops/`, `routes/`, `routes/<id>/`, `buses/live/`, `buses/<id>/eta/` with optional `?stop_id=` + `upcoming_stops`, `auth/*`) with 4-tier `crowd_status` (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57` on 45+11 = 56 cap).
- [x] **28/28** endpoint tests in `Backend/scripts/test_all_endpoints.py` (`last_test_results.json`: 2026-12-03) + **8/8** Stage 5.1 & `/resolve/` unit tests passing in `Backend/core/tests.py`.
- [x] Mappls vs TomTom vs Ola Maps API shootout script & afternoon baseline rescued to `Backend/scripts/experiments/` (`compare_apis.py`, `shootout_results.csv`).
- [x] Stage 5.1 unified `Backend/core/eta_service.py` (`ETAService`) wired across `TelemetryService.process_heartbeat` (`allow_live_refresh=False`), `PublicTransitService._shift_live_state` (`max_live_fetches=1`), and `PublicTransitService.get_bus_eta` (`max_live_fetches=2`) with directed edge snapping, L1/L2 `RouteSegmentTravelTime` cache, anti-stampede lock, atomic `ExternalApiUsage` budget, and token-redacted Mappls fallback.
- [ ] **P0 Next PR (Auth Hardening):** Add Admin `Login` screen in `Admin-Dashboard/src/App.jsx`, lock ALL `/api/v1/admin/*` endpoints with Admin JWT RBAC, and keep `POST /api/v1/admin/incidents/` accessible to `Conductor` role for ETM `EmergencyAlertScreen.js`.
- [ ] **Deploy Gate:** Run `python manage.py migrate` on Render (`0004`) before merging to `main`, and verify Mappls World Platform vs `route.mappls.com` quota/ToS in Mappls Console before setting `MAPPLS_ETA_ENABLED=True`.

### 2. ETM-Interface (`ETM-Interface/`)

- [x] Zero-mock Redux Toolkit store across 6 slices (`conductor`, `route`, `ticket`, `alerts`, `bus`, `updates`) wired to Django/PostGIS via Axios.
- [x] Compact mobile-first Ticket Booking UI (`Adult Male`, `Women 50% Off`, `Seniors 75+ Free`, `Children Half Fare`), 3-chip smart stop selector, `SelectField` modal dropdowns, Cash/UPI shift reconciliation, and rugged Slide-to-SOS.
- [x] Automated offline queue -> `/api/v1/sync/batch/` ingestion, mid-shift bus swap heartbeat sync, and `EXPO_PUBLIC_API_BASE_URL` / `app.config.js` hardening.
- [x] Expo SDK `~58.1.1` / React `19.3.0` / React Native `0.88.1` verified on Node `v26.14.0` (`ETM-Interface/.gitignore` hardened for `/android/`, `/ios/`, keystores).
- [ ] **Open Verification Gate (Physical Android Device Field Check):** Login -> live ticket -> airplane-mode offline queue -> reconnect `/api/v1/sync/batch/` -> 10s GPS heartbeat -> Slide-to-SOS.
- *Design Lock:* Keep `ETM-Interface/` intentionally free of ML charts — fast ticketing + telemetry sensor only.

### 3. Admin-Dashboard (`Admin-Dashboard/`)

- [x] Standalone React `18.3.1` + Vite `6.4.6` + Tailwind CSS + Leaflet + Recharts operational command center.
- [x] Persistent Revenue HUD, CartoDB Dark Matter live fleet radar, 45-passenger threshold chart, 1-Click Short-Trip Surge Deploy, Shift Dispatcher + mid-shift bus swap, Visual Route/Stop Builder, Dynamic Fare Control (10% midday discount), and Incident `Acknowledge` + `Resolve` (`IncidentCenter.jsx` shows `"Admin sign-in required to resolve incidents (full Admin Auth ships next)."` on `401`/`403`).
- [ ] **P0 Next PR:** Add Admin `Login` screen in `Admin-Dashboard/src/App.jsx` so managers obtain Admin JWTs cleanly for `/resolve/` and locked `/api/v1/admin/*` endpoints.
- [ ] **Open Gap:** Real-time WebSockets (Django Channels + Redis) — currently uses 10s HTTP polling (`useFleetData.js`), deferred until fleet scaling / Paper 2.
- [ ] **Open Gap (Stage 5 UI):** Rule-Based Route Advisor cards wired to `Send to Dispatcher` (human-confirmed), Corridor O/D Load view (`Live vs +1 hr` toggle), and Bottleneck polyline overlays & surge pins on Leaflet Dark Matter (no chatbot).

### 4. Swaym-Yatri (`Swaym-Yatri/`) — Single Active Passenger Client

- [x] **Single-Client Lock:** `Swaym-Yatri/` (Next.js 15 + React `18.3.1` PWA) is the sole active passenger client. `Swaym-Yatri/Expo-App/` is **FROZEN / ARCHIVED**.
- [x] **Theme Lock:** TRIXUL green palette retained (`#1f6b43` / `--green: #2c6d4f` in `globals.css`); Harsh's `3d157bb6` purple palette swap rejected.
- [x] Ported from `origin/harsh` (`4f2b2fc4`): stacked From/To search layout, `searchRequestRef` race guard, non-blocking background `/eta/` loading, arrival-sorted flat bus list, and composite `${route_id}-${bus_id}` key fix.
- [ ] **Remaining Stage 4 Ordered Tasks:** (a) reduce per-stop 10s `/eta/` fan-out, (b) auto-poll search `results` screen, (c) render 4-tier `crowd_status` badge (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57`), (d) Leaflet live map (`next/dynamic(..., { ssr: false })`), (e) QR Boarding Pass UI, (f) Lost & Found UI (pending backend endpoint).

---

## Stage 5 Architecture Lock (Pragmatic Lean MVP vs. Paper 2 Research Split)

1. **Unified `ETAService` + Segment-Cached Mappls `route_eta` Adapter (Implemented — Stage 5.1):** Directed edge projection snapping + L1/L2 `RouteSegmentTravelTime` cache (`TTL=600s`, `MAX_STALE=21600s`) + L1 anti-stampede lock + atomic `ExternalApiUsage` daily budget + deterministic dwell (`60s`) + $t=d/v$ fallback. `GET /api/v1/public/buses/<bus_id>/eta/` now treats `?stop_id=` as optional and returns `upcoming_stops`, `eta_source`, `traffic_updated_at`, and `dwell_seconds_per_stop` so `Swaym-Yatri/` can replace N-stop polling with 1 request per bus. *(Shootout note: Mappls `route_eta` beat TomTom `bus` and Ola Maps in `2026-12-09` afternoon tests; peak-hour/night runs and HTTP latency still to be logged for Paper 2.)*
2. **SQL Live Occupancy + Corridor O/D Matrix:** Exact PostgreSQL aggregation of active `Ticket` rows (45+11 = 56, 4 tiers) + `GROUP BY source_stop_id, dest_stop_id` historical O/D table — deterministic SQL, not ML.
3. **Isolated Synthetic History + Demand Surge Forecaster + Bottleneck Scoring (`Backend/ai_engine/`):** `generate_synthetic_history` targets **Neon `dev` ONLY** (isolated flag/schema so live demo revenue/tickets stay clean); train **XGBoost / LightGBM** locally, deploy lean `.joblib` inference (no PyTorch on Render) + speed-drop ratio Bottleneck Detector. *(Synthetic-trained models validate pipeline readiness, not real-world accuracy.)*
4. **Deterministic Rule-Based Route Advisor (`Admin-Dashboard`):** Merges Surge + O/D + Bottleneck into ranked action cards (`Signal`, `Impact`, `Action`, `Send to Dispatcher` pre-filling Shift Dispatcher with `AI suggested` tag; human confirms). Not a chatbot or 5th ML model.
5. **Paper 2 / Research Track & Stage 6:** BiLSTM / Residual DECN ETA ($\hat{T}_{\text{ETA}} = \sum \hat{t}_{\text{run}} + \sum \hat{t}_{\text{dwell}}$), IPF pass-holder / early-exit O/D reconstruction, real corridor Golden Test Set, GiST vs BRIN benchmarks (500–5,000 simulated buses), asymmetric ECDSA signed QR; Stage 6: Channels/WebSockets, IMU/vibration maintenance, NFC/RFID, ESC/POS printing, multi-tenant SaaS.

---

## Operational Hygiene & Active Notes

- **Secrets & DB Branch:** `Backend/.env` targets Neon `dev` and `Backend/ml_data/.env.ml` holds ML API keys; both are untracked and gitignored. **Open manual user task:** scrub commented `main` DB URL and admin credential notes from `Backend/.env` lines 20–24 and rotate password if exposed.
- **Git Branch Hygiene:** `Jawwad` synced with `origin/main` (`d1124b4f`); temporary `feat/stage5-eta-demand`, rescued `ml-stage5`, and 0-ahead stale branches (`Etm-Harsh-feature`, `pushable-changes`, `setup/neon-db`) cleaned up; old branch `Harsh` (`7714d4a7`, 11/41) retained until reviewed.
