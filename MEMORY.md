# TRIXUL Project Memory Scratchpad

## Current Focus & Status

- **Active Sprint:** `Jawwad` synced with `origin/main` (`PR #16` merged at `d1124b4f`); Stage 4 consolidated onto Next.js 15 PWA (`Swaym-Yatri/`); preparing **Stage 5 (Lean MVP Intelligence)**
- **Target Components:** `Backend`, `Admin-Dashboard`, `ETM-Interface`, `Swaym-Yatri` (`Swaym-Yatri/Expo-App/` **FROZEN / ARCHIVED**)
- **Master Plan Source:** `MASTER_EXECUTION_LOG.md` (Synchronized)

---

## Sub-Product Execution Trackers

### 1. Backend (`Backend/`)

- [x] Single-app `core` architecture (`models.py`, `services.py`, `views.py`, `serializers.py`, `urls.py`) — "Fat Services, Thin Views".
- [x] Custom SimpleJWT authentication via `EmployeeJWTAuthentication` (`authentication.py`) keyed to `emp_id`.
- [x] PostgreSQL + PostGIS integration with GeoDjango spatial queries (`Distance()`, `ST_Distance_Sphere`).
- [x] Database migrations `0002_ticket_payment_method_incident.py` and `0003_farerule_discount_percentage.py` applied.
- [x] All REST POST endpoints validated strictly via DRF Serializers before service execution; idempotent seeding via `seed_trixul.py`.
- [x] Stage 1–3 operational endpoints live: `auth/login/`, `auth/refresh/`, `routes/<id>/`, `telemetry/heartbeat/`, `ticketing/issue/`, `sync/batch/`, `ticketing/shift/<id>/summary/`, `admin/fleet/`, `admin/dispatch-options/`, `admin/shifts/`, `admin/shifts/<id>/close/`, `admin/shifts/<id>/reassign-bus/`, `admin/revenue/`, `admin/incidents/`, `admin/incidents/<id>/acknowledge/`, `admin/fare-controls/`, `admin/routes/`, `admin/routes/create/`, `admin/stops/`.
- [x] Read-only `/api/v1/public/*` Stage 4 boundary locked (`stops/`, `routes/`, `routes/<id>/`, `buses/live/`, `buses/<id>/eta/`, `auth/*`) with 4-tier `crowd_status` (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57` on 45+11 = 56 cap).
- [x] **28/28** endpoint tests verified in `Backend/scripts/test_all_endpoints.py` (`last_test_results.json`: 2026-12-03).
- [x] Mappls vs TomTom vs Ola Maps API shootout script & afternoon baseline rescued to `Backend/scripts/experiments/` (`compare_apis.py`, `shootout_results.csv`).
- [ ] **Open Gap:** `PATCH /api/v1/admin/incidents/<id>/resolve/` (`ACKNOWLEDGED -> RESOLVED` transition exists in `Incident.STATUS_CHOICES` only; endpoint + UI missing).
- [ ] **Open Gap:** Consolidate 3 duplicated kinematic $t=d/v$ spots in `Backend/core/services.py` (L241–243, L1336–1346, L1576–1579) into unified `ETAService` + segment-cached Mappls `route_eta` adapter.

### 2. ETM-Interface (`ETM-Interface/`)

- [x] Zero-mock Redux Toolkit store across 6 slices (`conductor`, `route`, `ticket`, `alerts`, `bus`, `updates`) wired to Django/PostGIS via Axios.
- [x] Compact mobile-first Ticket Booking UI (`Adult Male`, `Women 50% Off`, `Seniors 75+ Free`, `Children Half Fare`), 3-chip smart stop selector, `SelectField` modal dropdowns, Cash/UPI shift reconciliation, and rugged Slide-to-SOS.
- [x] Automated offline queue -> `/api/v1/sync/batch/` ingestion, mid-shift bus swap heartbeat sync, and `EXPO_PUBLIC_API_BASE_URL` / `app.config.js` hardening.
- [x] Expo SDK `~58.1.1` / React `19.3.0` / React Native `0.88.1` verified on Node `v26.14.0` (`ETM-Interface/.gitignore` hardened for `/android/`, `/ios/`, keystores).
- [ ] **Open Verification Gate (Physical Android Device Field Check):** Login -> live ticket -> airplane-mode offline queue -> reconnect `/api/v1/sync/batch/` -> 10s GPS heartbeat -> Slide-to-SOS.
- *Design Lock:* Keep `ETM-Interface/` intentionally free of ML charts — fast ticketing + telemetry sensor only.

### 3. Admin-Dashboard (`Admin-Dashboard/`)

- [x] Standalone React `18.3.1` + Vite `6.4.6` + Tailwind CSS + Leaflet + Recharts operational command center.
- [x] Persistent Revenue HUD, CartoDB Dark Matter live fleet radar, 45-passenger threshold chart, 1-Click Short-Trip Surge Deploy, Shift Dispatcher + mid-shift bus swap, Visual Route/Stop Builder, Dynamic Fare Control (10% midday discount), and Incident `Acknowledge` (`OPEN -> ACKNOWLEDGED`).
- [ ] **Open Gap:** Incident `Resolve` button & `/resolve/` integration (`ACKNOWLEDGED -> RESOLVED`).
- [ ] **Open Gap:** Real-time WebSockets (Django Channels + Redis) — currently uses 10s HTTP polling (`useFleetData.js`), deferred until fleet scaling / Paper 2.
- [ ] **Open Gap (Stage 5 UI):** Rule-Based Route Advisor cards wired to `Send to Dispatcher` (human-confirmed), Corridor O/D Load view (`Live vs +1 hr` toggle), and Bottleneck polyline overlays & surge pins on Leaflet Dark Matter (no chatbot).

### 4. Swaym-Yatri (`Swaym-Yatri/`) — Single Active Passenger Client

- [x] **Single-Client Lock:** `Swaym-Yatri/` (Next.js 15 + React `18.3.1` PWA) is the sole active passenger client. `Swaym-Yatri/Expo-App/` is **FROZEN / ARCHIVED**.
- [x] **Theme Lock:** TRIXUL green palette retained (`#1f6b43` / `--green: #2c6d4f` in `globals.css`); Harsh's `3d157bb6` purple palette swap rejected.
- [x] Ported from `origin/harsh` (`4f2b2fc4`): stacked From/To search layout, `searchRequestRef` race guard, non-blocking background `/eta/` loading, arrival-sorted flat bus list, and composite `${route_id}-${bus_id}` key fix.
- [ ] **Remaining Stage 4 Ordered Tasks:** (a) reduce per-stop 10s `/eta/` fan-out, (b) auto-poll search `results` screen, (c) render 4-tier `crowd_status` badge (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57`), (d) Leaflet live map (`next/dynamic(..., { ssr: false })`), (e) QR Boarding Pass UI, (f) Lost & Found UI (pending backend endpoint).

---

## Stage 5 Architecture Lock (Pragmatic Lean MVP vs. Paper 2 Research Split)

1. **Unified `ETAService` + Segment-Cached Mappls `route_eta` Adapter:** PostGIS route-stop snapping -> cached `stop_i -> stop_i+1` Mappls `route_eta` road time (`t_run`, TTL tuned to Mappls console quota) + deterministic dwell buffer (`t_dwell`) + $t=d/v$ fallback. *(Shootout note: Mappls `route_eta` beat TomTom `bus` and Ola Maps in `2026-12-09` afternoon tests; peak-hour/night runs and HTTP latency still to be logged for Paper 2.)*
2. **SQL Live Occupancy + Corridor O/D Matrix:** Exact PostgreSQL aggregation of active `Ticket` rows (45+11 = 56, 4 tiers) + `GROUP BY source_stop_id, dest_stop_id` historical O/D table — deterministic SQL, not ML.
3. **Isolated Synthetic History + Demand Surge Forecaster + Bottleneck Scoring (`Backend/ai_engine/`):** `generate_synthetic_history` targets **Neon `dev` ONLY** (isolated flag/schema so live demo revenue/tickets stay clean); train **XGBoost / LightGBM** locally, deploy lean `.joblib` inference (no PyTorch on Render) + speed-drop ratio Bottleneck Detector. *(Synthetic-trained models validate pipeline readiness, not real-world accuracy.)*
4. **Deterministic Rule-Based Route Advisor (`Admin-Dashboard`):** Merges Surge + O/D + Bottleneck into ranked action cards (`Signal`, `Impact`, `Action`, `Send to Dispatcher` pre-filling Shift Dispatcher with `AI suggested` tag; human confirms). Not a chatbot or 5th ML model.
5. **Paper 2 / Research Track & Stage 6:** BiLSTM / Residual DECN ETA ($\hat{T}_{\text{ETA}} = \sum \hat{t}_{\text{run}} + \sum \hat{t}_{\text{dwell}}$), IPF pass-holder / early-exit O/D reconstruction, real corridor Golden Test Set, GiST vs BRIN benchmarks (500–5,000 simulated buses), asymmetric ECDSA signed QR; Stage 6: Channels/WebSockets, IMU/vibration maintenance, NFC/RFID, ESC/POS printing, multi-tenant SaaS.

---

## Operational Hygiene & Active Notes

- **Secrets & DB Branch:** `Backend/.env` targets Neon `dev` and `Backend/ml_data/.env.ml` holds ML API keys; both are untracked and gitignored. **Open manual user task:** scrub commented `main` DB URL and admin credential notes from `Backend/.env` lines 20–24 and rotate password if exposed.
- **Git Branch Hygiene:** `Jawwad` synced with `origin/main` (`d1124b4f`); temporary `feat/stage5-eta-demand`, rescued `ml-stage5`, and 0-ahead stale branches (`Etm-Harsh-feature`, `pushable-changes`, `setup/neon-db`) cleaned up; old branch `Harsh` (`7714d4a7`, 11/41) retained until reviewed.
