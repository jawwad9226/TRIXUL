# Swaym Yatri — Stage 4 Group-Mate Handoff Guide

> **Single Primary Client Lock:** `Swaym-Yatri/` (**Next.js 15 + React 18 PWA**, `app/`, `components/TransitDashboard.jsx`, `lib/api.js`) is the **ONLY** active passenger client. `Swaym-Yatri/Expo-App/` is **FROZEN / ARCHIVED** — do not add new features or port changes into `Expo-App/`. Keep the TRIXUL green theme (`#1f6b43` / `--green`) in `app/globals.css`.

---

## 1. 3-Step Quickstart

1. **Start the TRIXUL Backend (`Backend/`):**
   ```bash
   cd Backend
   source venv/bin/activate
   python manage.py migrate && python manage.py seed_trixul
   python manage.py runserver 0.0.0.0:8000
   ```
2. **Configure `Swaym-Yatri/.env`:**
   ```env
   API_BASE_URL=http://localhost:8000
   NEXT_PUBLIC_MAP_TILE_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
   # Optional: override tile attribution if using a non-OpenStreetMap tile provider
   # NEXT_PUBLIC_MAP_ATTRIBUTION=
   ```
   *(For live deployment testing, set `API_BASE_URL=https://trixul.onrender.com`.)*
3. **Run the Commuter PWA:**
   ```bash
   cd Swaym-Yatri
   npm install
   npm run dev   # Opens at http://localhost:3000
   ```

---

## 2. Locked Public API Contract (`AllowAny`, Read-Only)

> **STRICT BOUNDARY:** Only call `/api/v1/public/*` endpoints. **NEVER** call `/api/v1/admin/*`, `/api/v1/auth/login/`, or `/api/v1/ticketing/*` from `Swaym-Yatri/`. Public endpoints are sanitized (no conductor IDs/names, JWTs, or shift revenue).

### A. `GET /api/v1/public/stops/` (optional `?q=<search>`)
```json
{
  "data_source": "live",
  "stops": [
    {
      "stop_id": "STP-AKL",
      "stop_name": "Akola Bus Stand",
      "name": "Akola Bus Stand",
      "code": "STP-AKL",
      "latitude": 20.7002,
      "longitude": 77.0022
    }
  ]
}
```

### B. `GET /api/v1/public/routes/`
Supports optional `?origin=<stop_id>&destination=<stop_id>` (or `origin_stop_id` / `destination_stop_id`) and `?q=<search>`.
```json
{
  "data_source": "live",
  "routes": [
    {
      "route_id": "route-102",
      "route_name": "Akola - Bhusawal Express",
      "origin_stop_id": "STP-AKL",
      "destination_stop_id": "STP-BSL",
      "stop_count": 4,
      "active_bus_count": 1,
      "stops": [
        { "stop_id": "STP-AKL", "stop_name": "Akola Bus Stand", "name": "Akola Bus Stand", "code": "STP-AKL", "latitude": 20.7002, "longitude": 77.0022, "sequence": 1, "distance_km": 0.0 }
      ],
      "fares": [
        { "from_stop_id": "STP-AKL", "to_stop_id": "STP-SHG", "fare": "73.75" }
      ],
      "concessions": {
        "mahila_sanman_discount_pct": 50,
        "senior_citizen_75_plus_free": true,
        "child_discount_pct": 50,
        "midday_discount_pct": 0.0,
        "notes": "Mahila Sanman Yojana 50% off; Senior Citizens (75+) free; Children (5-12) 50% off."
      }
    }
  ]
}
```
*(Detail view is also available at `GET /api/v1/public/routes/<route_id>/`.)*

### C. `GET /api/v1/public/buses/live/` (optional `?route_id=<id>&destination_stop_id=<id>`)
```json
{
  "data_source": "live",
  "buses": [
    {
      "bus_id": "bus-101",
      "bus_registration": "MH-30-AB-1234",
      "route_id": "route-102",
      "current_stop_id": "STP-AKL",
      "current_stop_name": "Akola Bus Stand",
      "next_stop_id": "STP-SHG",
      "next_stop_name": "Shegaon Bus Stand",
      "eta_minutes": 42,
      "latitude": 20.7095,
      "longitude": 76.9981,
      "speed_kmh": 45.5,
      "last_updated_at": "2026-12-03T12:30:00Z",
      "is_stale": false,
      "data_source": "live",
      "passenger_count": 18,
      "capacity_total": 56,
      "crowd_status": "LOW",
      "crowdedness_level": "green",
      "crowdedness_label": "Seats Available"
    }
  ]
}
```
**Crowd-Sense Tiers (`crowd_status` vs 45 seated + 11 standing = 56 cap):**
- `LOW` (`<= 35` passengers)
- `MODERATE` (`36–45` passengers)
- `FULL` (`46–56` passengers)
- `OVERLOAD` (`>= 57` passengers)

### D. `GET /api/v1/public/buses/<bus_id>/eta/` (optional `?stop_id=<stop_id>`)
`?stop_id=` is now **optional**. Calling without `?stop_id=` returns the full `upcoming_stops` schedule in **1 request per bus** (eliminating N-stop polling fan-out); passing `?stop_id=` also populates top-level `stop_id`, `distance_km`, `eta_minutes`, and `passed` (`true` with `0.0` km / `0` min if already passed).
- **Mandatory attribution:** Whenever `attribution` is non-null (i.e. `"ETA powered by Mappls"` when `eta_source` starts with `"mappls_world"`), display `"ETA powered by Mappls"` in the commuter UI.
- **Congestion semantics (`congestion_scope`):** `"leg"` means genuine per-leg typical comparison; `"route"` means corridor-wide ratio (`route_duration_s / route_typical_s`) — never label a `"route"` ratio as a specific road segment bottleneck; `null` when unavailable.

```json
{
  "bus_id": "bus-101",
  "stop_id": "STP-SHG",
  "distance_km": 33.292,
  "eta_minutes": 71,
  "speed_kmh": 45.5,
  "last_updated_at": "2026-12-25T10:46:50.424022Z",
  "is_stale": false,
  "data_source": "live",
  "passed": false,
  "eta_source": "mappls_world_car",
  "traffic_updated_at": "2026-12-25T10:47:31.256406Z",
  "dwell_seconds_per_stop": 60,
  "congestion_ratio": 1.065,
  "congestion_scope": "route",
  "traffic_basis": "estimated",
  "attribution": "ETA powered by Mappls",
  "upcoming_stops": [
    {
      "stop_id": "STP-SHG",
      "stop_name": "Shegaon Bus Stand",
      "stop_sequence": 2,
      "distance_km": 33.292,
      "eta_minutes": 71,
      "estimated_arrival_iso": "2026-12-25T11:57:56.897932+00:00",
      "eta_source": "mappls_world_car"
    }
  ]
}
```

---

## 3. Commuter Search and Live Tracking Flow

Implemented in `components/TransitDashboard.jsx` with compact responsive layout in `app/globals.css`:

1. **From** and **To** stop selectors stack vertically across desktop and mobile, with the swap button centred between them.
2. Submitting a search renders a flat list of active buses for matching routes (`sortedSearchBuses` keyed cleanly by `${route_id}-${bus_id}`).
3. Bus rows appear immediately when route and live-bus responses arrive; stop-specific ETA requests run in the background with stale-request cancellation (`searchRequestRef`) and sort buses with available ETAs first.
4. Selecting a bus opens the route detail view (stop timeline, GPS freshness badge, occupancy/capacity, and **Back to buses** navigation).

---

## 4. Team & Git Hygiene Rules (For Harsh)

1. **Sync cleanly after PR merge:** Reset/rebase `harsh` cleanly from updated `origin/main` before starting new commits.
2. **Scoped edits only:** Edit **ONLY** files inside `Swaym-Yatri/` (excluding `Swaym-Yatri/Expo-App/`, which is frozen).
3. **Never run workspace-wide Prettier:** Do **not** auto-format `Admin-Dashboard/`, `ETM-Interface/`, `Backend/`, or root Markdown files (`README.md`, `MASTER_EXECUTION_LOG.md`).
4. **Preserve theme & contracts:** Keep TRIXUL green (`#1f6b43` / `--green`) and never introduce mock arrays or `/api/v1/admin/*` calls.

---

## 5. Locked QR Boarding Pass Payload Schema

Keep digital boarding pass QR payloads in this exact structure so offline ETM verification remains compatible:

```json
{
  "ticket_id": "PASS-20261203-9F4A12",
  "route_id": "route-102",
  "origin_stop_id": "STP-AKL",
  "destination_stop_id": "STP-SHG",
  "passenger_breakdown": {
    "adult_male": 1,
    "women": 1,
    "senior_citizen": 0,
    "child": 0
  },
  "fare_paid": 110.63,
  "issued_at": "2026-12-03T13:10:00Z",
  "expires_at": "2026-12-03T19:10:00Z",
  "signature": "hmac-sha256-hex-digest"
}
```

---

## 6. Ordered Remaining Stage 4 Checklist

- [x] **(a) Reduce per-stop 10s `/eta/` fan-out & render attribution:** `TransitDashboard.jsx` now calls `GET /api/v1/public/buses/<bus_id>/eta/` once per active bus (no `?stop_id=`), populates `stopEtas` from `upcoming_stops[]`, labels `traffic_basis: "estimated"` / `eta_source: "kinematic"` / route-level `congestion_ratio` honestly, and renders `attribution` (`"ETA powered by Mappls"`) only when non-empty.
- [x] **(b) Auto-poll search `results` screen:** Polls active buses and single-call ETAs every 10s with `AbortController` and `searchRequestRef` stale-request cleanup.
- [x] **(c) Render 4-tier `crowd_status` badge:** Prefers backend `crowd_status` (`LOW`, `MODERATE`, `FULL`, `OVERLOAD`), falling back to `passenger_count` thresholds (`<=35`, `36–45`, `46–56`, `>=57`).
- [x] **(d) Live Map Tracking & `is_stale` honesty:** Dynamic Leaflet map (`next/dynamic(..., { ssr: false })`) with `isolation: isolate`, configurable `NEXT_PUBLIC_MAP_TILE_URL` (and optional `NEXT_PUBLIC_MAP_ATTRIBUTION`), empty-GPS fallback, and stale-signal honesty across `LiveBusMap.jsx`, `RouteProgress.jsx`, `LiveBadge`, search cards, and route detail.
- [ ] **(e) Digital QR Boarding Pass UI:** Generate and display scannable QR codes using the locked schema in Section 5.
- [ ] **(f) Lost & Found Tab:** Commuter item-report form linked to `route_id` / `bus_id` / approximate boarding time (awaiting public backend endpoint contract).
