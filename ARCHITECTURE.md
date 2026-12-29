# TRIXUL Architecture Notes

## Stage 6 — Multi-Tenant SaaS (PROPOSED)

> [!NOTE]
> **Planning spec only — do not build in Stage 5.** Do not add `Organization` tables, `ETMDevice` tables, or `SUPER_ADMIN` views right now. Keep Stage 5 code compatible by parameterizing services by `route_id` with no hardcoded single-operator assumptions.

### Why Shared Schema (Rejecting Schema-per-Tenant / `django-tenants`)

Earlier research notes mentioned PostgreSQL schema partitioning per tenant (`django-tenants`). **Schema-per-tenant is rejected for early-stage TRIXUL** because:

- Running migrations across $N$ schemas slows deploys on Render and Neon Serverless.
- Per-tenant schemas bloat connection pools and complicate PostGIS spatial indexing.
- It breaks **unified commuter discovery**: when a commuter searches `"Malkapur → Pune"`, they must see MSRTC and private operator buses together in a single query.

**Recommended Architecture:** Shared schema + `organization_id` FK + PostgreSQL Row-Level Security (RLS) + unified read-only public layer (`/api/v1/public/*`).

---

### Role Hierarchy & Isolation Blueprint

| Role | Scope | Key Powers | Hard Isolation Guard |
|---|---|---|---|
| `SUPER_ADMIN` | Platform (`organization = NULL`) | Onboards/suspends Organizations, creates 1–2 `ORG_ADMIN`s per org, verifies org compliance, sets per-org Mappls/API quotas, views platform health | Separate auth realm (`/api/v1/super-admin/*`, strong password + MFA later); never shares org Admin login route. Least-privilege default: **aggregates/counts only** (not raw tickets unless explicitly decided and audit-logged). |
| `ORG_ADMIN` | Single org (`organization_id NOT NULL`) | Creates/disables their own Conductors, registers/verifies their own ETM devices, creates org buses/routes/fare rules/shifts, views only their org's revenue, fleet, and SOS | JWT carries `org_id` + `role`; server ignores any `org_id` passed by the client and forces `organization_id = request.user.organization_id` on every query and write. |
| `CONDUCTOR` | Single org + 1 verified `ETMDevice` | Starts/runs only their assigned active shift & route, issues tickets, pushes GPS, triggers SOS to their own org's Admin Incident Center | No passwordless login (PIN + device key/binding); **no access to `/api/v1/admin/*`** (closes the current P1 over-privilege gap where Conductors read depot-wide `/admin/fleet/` and `/admin/dispatch-options/`). |
| Public Commuter | Global read-only (`/api/v1/public/*`) | Searches routes across all active orgs (MSRTC + private side-by-side) with `operator_name` & `operator_type` | Strips all revenue, employee, device, and internal incident fields. |

---

### Critical Database & Revenue Integrity Rules

- **Tenant-Isolated Tables (`organization_id NOT NULL`):**
  `Employee`, `ETMDevice` (device fingerprint, approval status, bound conductor or pool), `Bus`, `Route`, `RouteStop`, `FareRule`, `Shift`, `Ticket`, `BusLocation`, `Incident`, `ExternalApiUsage` (per-org daily quota bucket).
- **Shared Global Reference Table:**
  `Stop` (canonical physical Maharashtra bus stops with shared PostGIS `PointField`, verified by `SUPER_ADMIN` — optionally supporting org-private stops via nullable `organization_id`).
- **Prevent Cross-Org ID Collisions:**
  Route codes like `"06"` or `"102"` and employee codes like `"cond-001"` will collide across operators. Use UUID primary keys, or composite unique constraints: `(organization_id, emp_id)`, `(organization_id, bus_reg)`, `(organization_id, route_code)`.
- **3-Layer Isolation (Never trust only the frontend):**
  1. **JWT + Device Verification:** Verify `role`, `org_id`, and `device_status == 'VERIFIED'` on every write (`Ticket`, `Shift`, `Heartbeat`).
  2. **Backend Service Layer:** Mandatory tenant-scoped helpers (`require_org(user)`). Explicit cross-tenant invariant: reject any `Shift` creation where `shift.org`, `bus.org`, `conductor.org`, and `route.org` do not all match.
  3. **Database Layer (PostgreSQL RLS + Immutable Ledger):** Enable RLS policies keyed on session variable `app.current_org_id` as a safety net against a missed `.filter()`. Treat `Ticket` and `Shift` cash/UPI reconciliation rows as append-only financial ledger entries tied permanently to `organization_id` — never editable to move money between organizations.

---

### Immediate Stage 5 Compatibility Guardrail (Zero Rewrite Now)

- Keep Stage 5 services parameterized by `route_id` (no hardcoded global `"06"`, no global hardcoded fares, and no single-operator assumptions baked into `Backend/ai_engine/`).
- No database migrations, `Organization` models, or `SUPER_ADMIN` views are required until Stage 6 begins.
