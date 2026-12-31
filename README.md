<div align="center">
  <img src="Presentation/Trixul.jpeg" alt="TRIXUL Platform Logo" width="460" style="border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); margin-bottom: 16px;" />

  # TRIXUL
  ### Next-Gen Intelligent Transit & Fleet Orchestration Platform

  [![Python](https://img.shields.io/badge/Python-3.10%2B-blue.svg?logo=python&logoColor=white)](https://www.python.org/)
  [![Django](https://img.shields.io/badge/Django-4.2-green.svg?logo=django&logoColor=white)](https://www.djangoproject.com/)
  [![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-336791.svg?logo=postgresql&logoColor=white)](https://postgis.net/)
  [![React](https://img.shields.io/badge/React-18.3-61DAFB.svg?logo=react&logoColor=black)](https://react.dev/)
  [![React Native](https://img.shields.io/badge/React_Native-Expo_58-000020.svg?logo=expo&logoColor=white)](https://expo.dev/)
  [![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
  [![Status](https://img.shields.io/badge/Stages_1--2-Merged_(PR_%2316)-success.svg)](#-platform-roadmap)
</div>

---

## 📌 What is TRIXUL?

**TRIXUL** is an end-to-end, enterprise-grade public transport management and Automated Fare Collection System (AFCS). Inspired by real-world intercity transit operations like the Maharashtra State Road Transport Corporation (MSRTC), TRIXUL digitizes the entire lifecycle of bus transit:

<img src="Presentation/architecture.svg" alt="TRIXUL Architecture" width="100%" style="max-width: 1200px; height: auto; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); margin-bottom: 16px;" />
1. **At the Vehicle Level (ETM Node):** Equips bus conductors with rugged, offline-first Electronic Ticket Machines for one-handed fare issuance, automated government welfare deductions (e.g., Mahila Sanman Yojana 50% discount, 75+ free travel), 10-second GPS telemetry, and bump-proof emergency SOS reporting.
2. **At the Headquarters Level (Admin Command Center):** Provides depot managers with an operational command center displaying live fleet radar, 45-passenger route saturation alerts, instant mid-shift bus swap controls for breakdowns, dynamic fare controls (midday discounts), and automated end-of-shift cash vs. UPI financial reconciliation.
3. **At the Database Core (Central Brain):** Employs GeoDjango and PostgreSQL with PostGIS extensions to perform high-speed spatial calculations (live distance to upcoming stops, automated ETA projections, passenger load analytics) with zero mock or synthetic fallback layers.

---

##  Basic Workflow
<div align="center">
  <img src="Presentation/workflow.png" alt="TRIXUL Platform Wrokflow" style="border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); margin-bottom: 16px;" /> </div>

## 🏗️ Monorepo Architecture

TRIXUL is organized as a unified monorepo divided into dedicated, clean sub-products:

```text
TRIXUL/
├── Backend/                 # Django 4.2 + PostGIS Central Brain
│   ├── core/                # Models, Fat Services, Thin Views, Serializers, URLs
│   ├── management/commands/ # Idempotent demo database seeder (seed_trixul.py)
│   ├── scripts/             # 28-endpoint test suite & experiments/ (Mappls API shootout)
│   └── requirements.txt     # Python backend dependencies
│
├── Admin-Dashboard/         # Web Command Center (React 18 + Vite 6 + Tailwind CSS)
│   ├── src/api/             # Axios client & centralized REST services
│   ├── src/components/      # Persistent revenue HUD, Leaflet fleet radar, modal builders
│   ├── src/hooks/           # Real-time 10s polling hooks for fleet, revenue, and incidents
│   └── src/pages/           # Live Dashboard, Fleet HUD, Shift Dispatcher, Revenue, Incidents, Route Manager
│
├── ETM-Interface/           # Conductor Electronic Ticket Machine (React Native / Expo SDK 58)
│   ├── src/components/      # Thumb-steppers, smart stop chips, MetricPill, TicketTile
│   ├── src/screens/         # Ticketing, GPS status, Emergency Alert, Reconciliation, Fleet Directory
│   ├── src/services/        # Axios API bridge, encrypted storage, and offline batch queue
│   ├── src/store/           # Redux Toolkit store (conductor, route, ticket, bus, alerts, updates)
│   └── src/utils/           # Dynamic fare calculator and government concession engines
│
├── Swaym-Yatri/             # Public Passenger Platform (Next.js 15 PWA — primary client; Expo-App/ archived)
│   ├── app/                 # Welcome, OTP login, and commuter live tracker pages
│   ├── components/          # Stacked stop search, ETA-sorted bus list, live stop timeline
│   └── lib/                 # Sanitized /api/v1/public/* fetch client
│
└── Presentation/            # Platform assets, architecture decks, and visual branding
    └── Trixul.jpeg          # Official platform emblem
```

---

## ⚡ Core Platform Capabilities

### 1. Zero-Mock Data Integrity
All analytics, financial totals, and live statuses pull from real-time PostgreSQL queries. Every ticket issued directly updates the route passenger volume, driver cash/UPI audit logs, and global command center metrics.

### 2. High-Speed PostGIS Telemetry & Dynamic ETAs
Conductor terminals broadcast 10-second GPS telemetry (`latitude`, `longitude`, `speed`). The backend uses PostGIS spatial functions (`Distance()`, `ST_Distance_Sphere`) to match the bus to its route stop sequence, calculate the next stop, and compute dynamic arrival times.

### 3. Rural Dead-Zone Batch Ingestion (`POST /api/v1/sync/batch/`)
When buses pass through cellular blind spots, tickets are saved to encrypted on-device storage. Once a network handshake is re-established, the ETM executes an atomic batch ingestion to sync all tickets into PostgreSQL without duplicates or data loss.

### 4. Dynamic Mid-Shift Bus Swap Protocol
If a bus breaks down on the highway, depot controllers can dynamically reassign a replacement bus to the active shift via the command center. The conductor's terminal automatically updates to the new vehicle registration during the next heartbeat without resetting passenger logs or shift revenue.

### 5. Rugged "Slide to SOS" Emergency Gesture
On bumpy rural roads, standard touch buttons can be triggered accidentally. The ETM incorporates a physical swipe-to-confirm slider component that requires a deliberate horizontal gesture before broadcasting an emergency alarm to depot dispatch.

### 6. Dynamic Fare Control & Concessions
Depot managers can push instantaneous off-peak midday discounts (e.g., 10% off) or toggle government welfare concession rules (Mahila Sanman Yojana, Senior Citizens, Child half-fare) across the fleet in real time.

---

## 🚦 Platform Roadmap & Milestones

| Stage | Focus Area | Status | Key Deliverables |
| :---: | :--- | :---: | :--- |
| **Stage 1 & 2** | **ETM Node & Central Brain** | ✅ *Merged (`PR #16`)* | Django/PostGIS schema, Expo SDK 58 ETM UI, 2x2 steppers, GPS heartbeat, offline batch sync, shift closure, 28/28 endpoint tests *(physical Android field check open)*. |
| **Stage 3** | **Admin Command Center** | 🔄 *Core Ops Live* | React 18 + Vite 6 HUD, CartoDB Dark Matter radar, 45-pax surge alerts, 1-click deploy, mid-shift swap, incident `acknowledge/` *(open: `resolve/`, WebSockets, Stage 5 AI panels)*. |
| **Stage 4** | **Public Passenger Platform** | 🤝 *Active (`Swaym-Yatri/` PWA)* | Next.js 15 PWA (`Expo-App/` archived) wired to `/api/v1/public/*` with stacked search & ETA-sorted bus list *(open: Leaflet map, `crowd_status` badge, QR pass, Lost & Found)*. |
| **Stage 5** | **AI & Predictive Optimization** | 🔄 *Next Goal (MVP / Paper 2)* | **MVP:** Unified `ETAService` + cached Mappls `route_eta`, SQL O/D matrix, Neon `dev` `.joblib` XGBoost/LightGBM surge + speed-drop bottleneck, deterministic Route Advisor. **Research:** BiLSTM/DECN ETA & IPF O/D. |
| **Stage 6** | **Cloud & Hardware Integration** | 📋 *Backlog* | Django Channels + Redis WebSockets, vibration/IMU maintenance, ESC/POS Bluetooth thermal printers, NFC/RFID smart card scanners, multi-tenant SaaS. |

---

## 🏁 Getting Started

### 1. Boot the Backend (Django + PostgreSQL)

```bash
# Navigate to Backend
cd Backend

# Create & activate virtual environment
python3 -m venv venv
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
# Ensure your PostgreSQL & PostGIS credentials are set in .env

# Run migrations & seed demo data
python manage.py migrate
python manage.py seed_trixul

# Start Django API server
python manage.py runserver 0.0.0.0:8000
```

> **Run Test Suite:** Verify all 28 API endpoints anytime with:
> ```bash
> python scripts/test_all_endpoints.py
> ```

---

### 2. Boot the Admin Command Center (Web)

```bash
# In a new terminal:
cd Admin-Dashboard

# Install packages
npm install

# Configure environment
cp .env.example .env
# Set: VITE_API_BASE_URL=http://localhost:8000

# Start Vite development server
npm run dev
# Command center will open at http://localhost:5173
```

---

### 3. Boot the ETM Interface (Conductor App)

```bash
# In a new terminal:
cd ETM-Interface

# Install packages
npm install

# Start Expo development server
npm run web       # Launch in browser
# or
npm run android   # Launch on Android emulator or physical device
```

---

## 📡 API Reference Overview

| Endpoint | Method | Component | Purpose |
| :--- | :---: | :---: | :--- |
| `/api/v1/auth/login/` | `POST` | ETM | Conductor authentication & assigned shift retrieval |
| `/api/v1/routes/<id>/` | `GET` | ETM | Route sequence, PostGIS stops, and fare matrix initialization |
| `/api/v1/telemetry/heartbeat/` | `POST` | ETM | 10-second GPS telemetry ping with PostGIS ETA calculation |
| `/api/v1/ticketing/issue/` | `POST` | ETM | Issue single or group ticket to PostgreSQL |
| `/api/v1/sync/batch/` | `POST` | ETM | Atomic batch ingestion of queued offline tickets |
| `/api/v1/ticketing/shift/<id>/summary/` | `GET` | ETM / Admin | Live shift reconciliation (Cash vs. UPI) |
| `/api/v1/admin/fleet/` | `GET` | Admin / ETM | Real-time vehicle positions, speed, occupancy, and AI alerts |
| `/api/v1/admin/dispatch-options/` | `GET` | Admin | Registered conductors, buses, and routes directory |
| `/api/v1/admin/shifts/` | `GET` / `POST` | Admin | List shifts / Dispatch new shift to wake ETM |
| `/api/v1/admin/shifts/<id>/close/` | `POST` | Admin | Shift closure & depot reconciliation |
| `/api/v1/admin/shifts/<id>/reassign-bus/` | `POST` | Admin | Mid-shift vehicle swap on highway breakdowns |
| `/api/v1/admin/revenue/` | `GET` | Admin | Financial breakdown (Cash vs. UPI, route & conductor rankings) |
| `/api/v1/admin/incidents/` | `GET` / `POST` | Admin / ETM | Incident reporting & control center alert queue |
| `/api/v1/admin/incidents/<id>/acknowledge/` | `PATCH` | Admin | Acknowledge and silence emergency SOS alarms |
| `/api/v1/admin/fare-controls/` | `GET` / `POST` | Admin | Dynamic tariff control & midday discount pushes |
| `/api/v1/admin/routes/` | `GET` | Admin | Route and stop sequence index |
| `/api/v1/admin/routes/create/` | `POST` | Admin | Visual route builder and fare rule deployer |
| `/api/v1/admin/stops/` | `GET` / `POST` | Admin | Map-click GPS stop registration |

---

## 👥 Authors & Team

Developed as an integrated public transport innovation platform by the **TRIXUL Engineering Team**.
