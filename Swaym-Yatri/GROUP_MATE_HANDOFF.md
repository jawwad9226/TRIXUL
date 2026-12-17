# Swaym Yatri — Stage 4 Group-Mate Handoff Guide

> **Client Stack:** `Swaym-Yatri/` is a **Next.js 15 + React 18 PWA** (`app/`, `components/TransitDashboard.jsx`, `lib/api.js`), paired with a companion **Expo SDK 58 + React Native 0.88.1** mobile app in `Swaym-Yatri/Expo-App/`.

---

## 1. 3-Step Quickstart

1. **Start the TRIXUL Backend (`Backend/`):**
   ```bash
   cd Backend
   source venv/bin/activate
   python manage.py migrate && python manage.py seed_trixul
   python manage.py runserver 0.0.0.0:8000
   ```
2. **Configure `Swaym-Yatri/.env`** (or `Swaym-Yatri/Expo-App/.env`):
   ```env
   API_BASE_URL=http://localhost:8000
   ```
   _(For live deployment testing, set `API_BASE_URL=https://your-app-name.onrender.com`.)_
3. **Run the Commuter App:**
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
        {
          "stop_id": "STP-AKL",
          "stop_name": "Akola Bus Stand",
          "name": "Akola Bus Stand",
          "code": "STP-AKL",
          "latitude": 20.7002,
          "longitude": 77.0022,
          "sequence": 1,
          "distance_km": 0.0
        }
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

_(Detail view is also available at `GET /api/v1/public/routes/<route_id>/`.)_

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

**Crowd-Sense Tiers (`crowd_status` vs 56-seat capacity):**

- `LOW` (`< 36` passengers)
- `MODERATE` (`36–45` passengers)
- `FULL` (`46–56` passengers)
- `OVERLOAD` (`57+` passengers)

_(Stop-specific PostGIS ETA is also available at `GET /api/v1/public/buses/<bus_id>/eta/?stop_id=<stop_id>`.)_

---

## 3. Commuter Search and Live Tracking Flow

The public dashboard search is implemented in `components/TransitDashboard.jsx`, with its responsive layout in `app/globals.css`.

1. The **From** and **To** stop selectors are stacked vertically on desktop and mobile. The swap control sits between them.
2. Submitting a search displays a flat list of active buses for matching routes, with each bus as a separate selectable row.
3. Bus rows are displayed as soon as route and live-bus data arrive. Stop-specific ETA requests run in the background so they do not delay the initial list. With a selected origin, rows are sorted by estimated arrival at that stop; buses without an ETA appear after buses with an ETA. The list re-sorts as ETA responses arrive. When no origin is selected, the available live-bus ETA is used.
4. Selecting a bus opens its route detail view. It shows the stop timeline and bus position, arrival information, GPS freshness (live or last known), and occupancy/capacity. Use **Back to buses** to return to the results.

The companion Expo app (`Expo-App/App.js`) applies compact sizing below 480px to its search row, results, route timeline, and live-bus details while retaining trip and capacity information.

---

## 4. Locked QR Boarding Pass Payload Schema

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

## 5. Remaining Stage 4 Feature Checklist

- [ ] **Live Map Tracking:** Plot active buses from `/api/v1/public/buses/live/` on an interactive map alongside route stop markers.
- [ ] **Dynamic ETA Display:** Show `eta_minutes` / `next_stop_name` and stop-specific `/eta/` updates on 10s polling.
- [ ] **4-Tier Crowdedness Badge:** Render `crowd_status` (`LOW`, `MODERATE`, `FULL`, `OVERLOAD`) cleanly on bus cards.
- [ ] **Digital QR Boarding Pass UI:** Generate and display scannable QR codes using the locked schema above.
- [ ] **Lost & Found Tab:** Commuter item-report form linked to `route_id` / `bus_id` / approximate boarding time (backend public endpoint to be added if needed).
