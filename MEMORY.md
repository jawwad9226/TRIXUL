# TRIXUL Project Memory Scratchpad

## Current Focus & Status

- **Active Sprint:** **P0 Admin Auth & RBAC Lockdown** implemented on `fix/p0-admin-auth-lockdown` (pending final user review/PR; **DO NOT** merge without creating Admin account on Render); Stage 3 `/resolve/` & Stage 5.1 Mappls World `/v1/routes` `ETAService` verified earlier on `Jawwad`.
- **Target Components:** `Backend`, `Admin-Dashboard`, `ETM-Interface`, `Swaym-Yatri` (`Swaym-Yatri/Expo-App/` **FROZEN / ARCHIVED**)
- **Master Plan Source:** `MASTER_EXECUTION_LOG.md` (Synchronized)

---

## Sub-Product Execution Trackers

### 1. Backend (`Backend/`)

- [x] Single-app `core` architecture (`models.py`, `services.py`, `views.py`, `serializers.py`, `urls.py`) — "Fat Services, Thin Views".
- [x] Custom SimpleJWT authentication via `EmployeeJWTAuthentication` (`authentication.py`) keyed to `emp_id`, rejecting falsy `emp_id`/`user_id` claims and checking `is_active`.
- [x] **P0 Auth & RBAC Lockdown (`fix/p0-admin-auth-lockdown`):** Global fail-closed DRF defaults (`EmployeeJWTAuthentication`, `IsAuthenticated`) in `settings.py`; explicit `AllowAny` ONLY on `/api/v1/health/`, `/api/v1/public/*`, `/api/v1/auth/login/`, `/api/v1/auth/refresh/`, and `/api/v1/admin/auth/login/`. Nullable PBKDF2 `Employee.password` (`0006_employee_password`), idempotent `create_admin` management command (`len >= 12`, non-Admin abort), password-verified `POST /api/v1/admin/auth/login/` with `ScopedRateThrottle` (`10/min`), passwordless `/api/v1/auth/login/` rejecting `role == 'Admin'`, `IsConductorOrAdmin` on Stage 1–2 ETM views + 6 shared `/api/v1/admin/*` handlers (`POST /admin/shifts/` scopes `Conductor` to own `emp_id`), and `IsAdminEmployee` on remaining Admin-only endpoints.
- [x] PostgreSQL + PostGIS integration with GeoDjango spatial queries (`Distance()`, `ST_Distance_Sphere`).
- [x] Database migrations `0002`, `0003`, `0004`, `0005`, and `0006_employee_password` applied on Neon `dev`.
- [x] All REST POST endpoints validated strictly via DRF Serializers before service execution; idempotent seeding via `seed_trixul.py`.
- [x] Stage 1–3 operational endpoints live: `auth/login/`, `auth/refresh/`, `routes/<id>/`, `telemetry/heartbeat/`, `ticketing/issue/`, `sync/batch/`, `ticketing/shift/<id>/summary/`, `admin/fleet/`, `admin/dispatch-options/`, `admin/shifts/`, `admin/shifts/<id>/close/`, `admin/shifts/<id>/reassign-bus/`, `admin/revenue/`, `admin/incidents/`, `admin/incidents/<id>/acknowledge/`, `admin/incidents/<id>/resolve/` (Admin JWT RBAC), `admin/fare-controls/`, `admin/routes/`, `admin/routes/create/`, `admin/stops/`.
- [x] Read-only `/api/v1/public/*` Stage 4 boundary locked (`stops/`, `routes/`, `routes/<id>/`, `buses/live/`, `buses/<id>/eta/` with optional `?stop_id=` + `upcoming_stops` + `congestion_ratio` + `congestion_scope` + `traffic_basis` + `attribution`, `auth/*`) with 4-tier `crowd_status` (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57` on 45+11 = 56 cap).
- [x] **15/15** unit tests (`6` `P0AdminAuthAndRbacTests` + `9` `Stage51MapplsWorldEtaAndResolveTests`) passing in `Backend/core/tests.py` + **31/31** E2E checks passing in `Backend/scripts/test_all_endpoints.py` on Neon `dev` (`CLEANUP_CHECK 0 0 0`).
- [x] Mappls vs TomTom vs Ola Maps API shootout script & afternoon baseline rescued to `Backend/scripts/experiments/` (`compare_apis.py`, `shootout_results.csv`).
- [x] Stage 5.1 unified `Backend/core/eta_service.py` (`ETAService`) migrated to **Mappls World** (`POST https://api.mappls.world/v1/routes` via `X-Mappls-Key`, project `prj_wzs8xj7v9zqf`, ₹0 Free Plan `50k/mo` UTC / `60 req/min`, paid cap OFF; legacy ₹997.92 wallet kept untouched for manual Paper 2 checks only): multi-waypoint 1-call route refresh + `<=25`-stop overlapping chunking, `ETA_BUS_SPEED_FACTOR=1.15` (uncalibrated pending field GPS rides) + `60s` dwell, route-level L1 lock (`10s`), L1/L2 `RouteSegmentTravelTime` operational overwrite cache (`TTL=900s`, `MAX_STALE=21600s` — never ML training data), UTC `ExternalApiUsage` budget (`200` recommended on local `dev` / `1000` on Render `main`), and `X-RateLimit-Remaining` guard (`5` threshold on `60 req/min` window, verified `59` live).
- [x] **Render Deploy / `entrypoint.sh` Resolved:** `Dockerfile` (`CMD ["/app/entrypoint.sh"]`) + `entrypoint.sh` (`100755`, LF) auto-runs `collectstatic --noinput` → `migrate --noinput` → `gunicorn --workers 1 --threads 4 --timeout 60` (`512 MB` Free RAM), aligning directly with `LocMemCache` + DB L2 cache.
- [x] **P0 Auth Hardening (`fix/p0-admin-auth-lockdown`):** Admin `<AdminLogin />` gate + Sign Out + single-flight `401` refresh interceptor in `Admin-Dashboard/`, all `/api/v1/admin/*` routes locked by default, falsy JWT claims rejected in `Backend/core/authentication.py`, and `Conductor` access preserved for `POST /api/v1/admin/incidents/` (ETM SOS) + ETM-shared lookups (`POST /admin/shifts/` scoped to own `emp_id`).
- [ ] **Render Rollout Requirement (Before/On Merging P0 Auth PR):** After `entrypoint.sh` applies `0006_employee_password`, run `./venv/bin/python manage.py create_admin` (with `TRIXUL_ADMIN_EMP_ID` + `TRIXUL_ADMIN_PASSWORD` len >= 12) in Render Shell to provision the live Depot Admin before logging into `Admin-Dashboard/`.
- [ ] **Deferred P1 Security Risks:** (1) `Conductor` login (`/api/v1/auth/login/`) remains passwordless until device-bound PIN/OTP hardening; (2) `Conductor` still has read access to `/api/v1/admin/fleet/` & `/api/v1/admin/dispatch-options/` for ETM startup; (3) ETM ticketing/telemetry/`shift_id` summary endpoints lack per-`shift_id` ownership verification against `request.user.emp_id`; (4) `Employee` model has no `is_active` DB column yet (`getattr(..., True)` is a no-op until added).
- [ ] **Render Env Check (Before Merging `Jawwad` → `main`):** Set `MAPPLS_WORLD_API_KEY`, `MAPPLS_ETA_ENABLED=True`, `MAPPLS_DAILY_BUDGET=1000` (`200` on `dev`), `MAPPLS_SEGMENT_CACHE_TTL_SECONDS=900`, `MAPPLS_MIN_REMAINING_QUOTA=5` in Render environment (`entrypoint.sh` runs `migrate --noinput` automatically on boot).

### 2. ETM-Interface (`ETM-Interface/`)

- [x] Zero-mock Redux Toolkit store across 6 slices (`conductor`, `route`, `ticket`, `alerts`, `bus`, `updates`) wired to Django/PostGIS via Axios.
- [x] Compact mobile-first Ticket Booking UI (`Adult Male`, `Women 50% Off`, `Seniors 75+ Free`, `Children Half Fare`), 3-chip smart stop selector, `SelectField` modal dropdowns, Cash/UPI shift reconciliation, and rugged Slide-to-SOS.
- [x] Automated offline queue -> `/api/v1/sync/batch/` ingestion, mid-shift bus swap heartbeat sync, and `EXPO_PUBLIC_API_BASE_URL` / `app.config.js` hardening.
- [x] Expo SDK `~58.1.1` / React `19.3.0` / React Native `0.88.1` verified on Node `v26.14.0` (`ETM-Interface/.gitignore` hardened for `/android/`, `/ios/`, keystores).
- [ ] **Open Verification Gate (Physical Android Device Field Check):** Login -> live ticket -> airplane-mode offline queue -> reconnect `/api/v1/sync/batch/` -> 10s GPS heartbeat -> Slide-to-SOS.
- *Design Lock:* Keep `ETM-Interface/` intentionally free of ML charts — fast ticketing + telemetry sensor only.

### 3. Admin-Dashboard (`Admin-Dashboard/`)

- [x] Standalone React `18.3.1` + Vite `6.4.6` + Tailwind CSS + Leaflet + Recharts operational command center.
- [x] **P0 Auth Hardening (`fix/p0-admin-auth-lockdown`):** Added `<AdminLogin />` in `Admin-Dashboard/src/components/AdminLogin.jsx`, gated `<AppRoutes />` in `Admin-Dashboard/src/App.jsx`, added Sign Out in `Layout.jsx`, and wired single-flight `401` refresh in `Admin-Dashboard/src/api/client.js`.
- [x] Persistent Revenue HUD, CartoDB Dark Matter live fleet radar, 45-passenger threshold chart, 1-Click Short-Trip Surge Deploy, Shift Dispatcher + mid-shift bus swap, Visual Route/Stop Builder, Dynamic Fare Control (10% midday discount), and Incident `Acknowledge` + `Resolve`.
- [ ] **Open Gap:** Real-time WebSockets (Django Channels + Redis) — currently uses 10s HTTP polling (`useFleetData.js`), deferred until fleet scaling / Paper 2.
- [ ] **Open Gap (Stage 5 UI + Mandatory Attribution):** Rule-Based Route Advisor cards wired to `Send to Dispatcher` (human-confirmed), Corridor O/D Load view (`Live vs +1 hr` toggle), Bottleneck polyline overlays & surge pins on Leaflet Dark Matter (no chatbot), and render `"ETA powered by Mappls"` attribution on Admin ETA/map panels when Mappls-sourced.

### 4. Swaym-Yatri (`Swaym-Yatri/`) — Single Active Passenger Client

- [x] **Single-Client Lock:** `Swaym-Yatri/` (Next.js 15 + React `18.3.1` PWA) is the sole active passenger client. `Swaym-Yatri/Expo-App/` is **FROZEN / ARCHIVED**.
- [x] **Theme Lock:** TRIXUL green palette retained (`#1f6b43` / `--green: #2c6d4f` in `globals.css`); Harsh's `3d157bb6` purple palette swap rejected.
- [x] Ported from `origin/harsh` (`4f2b2fc4`): stacked From/To search layout, `searchRequestRef` race guard, non-blocking background `/eta/` loading, arrival-sorted flat bus list, and composite `${route_id}-${bus_id}` key fix.
- [ ] **Remaining Stage 4 Ordered Tasks:** (a) reduce per-stop 10s `/eta/` fan-out, (b) auto-poll search `results` screen, (c) render 4-tier `crowd_status` badge (`LOW <=35`, `MODERATE 36–45`, `FULL 46–56`, `OVERLOAD >=57`), (d) Leaflet live map (`next/dynamic(..., { ssr: false })`), (e) QR Boarding Pass UI, (f) Lost & Found UI (pending backend endpoint).

---

## Stage 5 Architecture Lock (Pragmatic Lean MVP vs. Paper 2 Research Split)

1. **Unified `ETAService` + Segment-Cached Mappls World Adapter (Implemented — Stage 5.1):** *"Traffic-modelled routing API + bus dwell calibration"* (`trafficBasis="estimated"`, `ETA_BUS_SPEED_FACTOR=1.15` uncalibrated pending field GPS rides; NOT live probe traffic or DL ETA). Uses directed edge snapping + 1-call multi-waypoint Mappls World `POST /v1/routes` (`<=25`-stop overlapping chunks) + route-level L1 lock + L1/L2 `RouteSegmentTravelTime` operational cache (`TTL=900s`, `MAX_STALE=21600s` — never stored for ML training) + UTC `ExternalApiUsage` budget + `X-RateLimit-Remaining` guard + `60s` dwell + $t=d/v$ fallback. `GET /api/v1/public/buses/<bus_id>/eta/` treats `?stop_id=` as optional and returns `upcoming_stops`, `congestion_ratio`, `congestion_scope` (`"leg" | "route" | null` — live test returned `"route"` at `1.065` without fabricating per-leg baselines), `traffic_basis`, and mandatory `"attribution": "ETA powered by Mappls"`. *(Legacy ₹997.92 wallet kept untouched for manual Paper 2 checks only.)*
2. **SQL Live Occupancy + Corridor O/D Matrix:** Exact PostgreSQL aggregation of active `Ticket` rows (45+11 = 56, 4 tiers) + `GROUP BY source_stop_id, dest_stop_id` historical O/D table — deterministic SQL, not ML.
3. **Isolated Synthetic History + Demand Surge Forecaster + Bottleneck Scoring (`Backend/ai_engine/`):** `generate_synthetic_history` targets **Neon `dev` ONLY** (isolated flag/schema so live demo revenue/tickets stay clean); train **XGBoost / LightGBM** locally, deploy lean `.joblib` inference (no PyTorch on Render) + speed-drop ratio Bottleneck Detector. *(Synthetic-trained models validate pipeline readiness, not real-world accuracy.)*
4. **Deterministic Rule-Based Route Advisor (`Admin-Dashboard`):** Merges Surge + O/D + Bottleneck into ranked action cards (`Signal`, `Impact`, `Action`, `Send to Dispatcher` pre-filling Shift Dispatcher with `AI suggested` tag; human confirms). Not a chatbot or 5th ML model.
5. **Paper 2 / Research Track & Stage 6:** BiLSTM / Residual DECN ETA ($\hat{T}_{\text{ETA}} = \sum \hat{t}_{\text{run}} + \sum \hat{t}_{\text{dwell}}$), IPF pass-holder / early-exit O/D reconstruction, real corridor Golden Test Set, GiST vs BRIN benchmarks (500–5,000 simulated buses), asymmetric ECDSA signed QR; Stage 6: Channels/WebSockets, IMU/vibration maintenance, NFC/RFID, ESC/POS printing, multi-tenant SaaS.

---

## Stage 6 — Multi-Tenant SaaS (PROPOSED)

- **Decision (Plan Now, Build in Stage 6):** Shared PostgreSQL schema + `organization_id` FK + Row-Level Security (`app.current_org_id`) + unified `/api/v1/public/*` read layer (rejecting schema-per-tenant / `django-tenants` so migrations stay fast, PostGIS stays clean, and commuters see MSRTC + private operators together).
- **Roles & Integrity:** `SUPER_ADMIN` (separate `/api/v1/super-admin/*` realm, aggregates only by default), `ORG_ADMIN` (server-enforced `organization_id` from JWT), `CONDUCTOR` (PIN + verified `ETMDevice`, zero `/api/v1/admin/*` access), global read-only Public Commuter (`operator_name` + `operator_type`). Tenant-isolated tables include `Employee`, `ETMDevice`, `Bus`, `Route`, `RouteStop`, `FareRule`, `Shift`, `Ticket`, `BusLocation`, `Incident`, `ExternalApiUsage`; `Stop` stays shared globally (optional nullable `organization_id`). Use UUID PKs or org-scoped unique keys, 3-layer isolation (JWT+device, `require_org(user)` + shift/bus/conductor/route org-match invariant, PostgreSQL RLS + append-only ledger).
- **Full Spec:** See [ARCHITECTURE.md](ARCHITECTURE.md).
- **Stage 5 Guardrail (Now):** Zero schema/code rewrite — just parameterize Stage 5 services by `route_id` with no hardcoded `"06"`, fares, or single-operator assumptions in `Backend/ai_engine/`.

---

## Operational Hygiene & Active Notes

- **Secrets & DB Branch:** `Backend/.env` targets Neon `dev` and `Backend/ml_data/.env.ml` holds ML API keys; both are untracked and gitignored. **Open manual user task:** scrub commented `main` DB URL and admin credential notes from `Backend/.env` lines 20–24 and rotate password if exposed.
- **Git Branch Hygiene:** `Jawwad` synced with `origin/main` (`d1124b4f`); temporary `feat/stage5-eta-demand`, rescued `ml-stage5`, and 0-ahead stale branches (`Etm-Harsh-feature`, `pushable-changes`, `setup/neon-db`) cleaned up; old branch `Harsh` (`7714d4a7`, 11/41) retained until reviewed.
