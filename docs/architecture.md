# EcoShare AI — System Architecture (Phase 1 Foundation)

## 1. Architectural Goals

EcoShare AI is designed as a modular, production-oriented full-stack platform capable of scaling from Phase 1 identity and database foundations into multi-role food redistribution, real-time dispatch coordination, and AI/ML demand and matching optimization.

Key architectural principles:

- **Clear Separation of Concerns**: Frontend (`frontend/`), Backend API (`api/`), and Database (`MongoDB Atlas`) are independently deployable tiers.
- **Layered Backend Design**: Routes, Controllers, Services, Schemas, Models, Core Security/Config, and Database Management are cleanly decoupled inside `api/app/`.
- **AI/ML & Live Tracking Readiness**: `api/app/ml/` serves the trained `GradientBoostingRegressor` food-demand forecaster alongside `matching_service.py` (`rule_based_v1`), `tracking_service.py` (`delivery_locations`), and `ws_manager.py` (`/ws/tracking/{allocation_id}`).
- **Preservation of Legacy Work**: Existing internship prototype folders (`backend/` Express server and `ecoshare-frontend/` JSX app) remain preserved alongside the new Phase 1 foundation (`api/` + `frontend/`).

---

## 2. High-Level System Diagram

```
+-------------------------------------------------------------+
|                     Frontend (Vercel)                       |
|   React + Vite + TypeScript + Tailwind CSS + React Router   |
|   Axios Client (JWT Bearer Interceptor) + AuthContext       |
+------------------------------+------------------------------+
                               | HTTPS / JSON (/api/v1/*)
                               v
+-------------------------------------------------------------+
|                   Backend API (Render)                      |
|           Python + FastAPI + Pydantic + Uvicorn             |
|                                                             |
|  Routes (/api/v1) -> Controllers -> Services -> DB Layer    |
|  Security: bcrypt hashing, PyJWT tokens, RBAC guards,       |
|            CORS policy, Auth Rate Limiter, Error Handler    |
|  Reserved Extension: api/app/ml/ (Phase 2+ AI/ML Engine)    |
+------------------------------+------------------------------+
                               | MongoDB Wire Protocol (TLS)
                               v
+-------------------------------------------------------------+
|                 Database (MongoDB Atlas)                    |
|   Database: ecoshare_ai (15 normalized collections)         |
|   Driver: Motor (async PyMongo) + Indexed Queries           |
+-------------------------------------------------------------+
```

---

## 3. Backend Layering (`api/app/`)

| Layer | Directory | Responsibility |
| :--- | :--- | :--- |
| Entry Point | `app/main.py` | App factory, lifespan DB lifecycle, CORS middleware, exception handler registration |
| Core | `app/core/` | Typed Pydantic settings (`config.py`), logging, bcrypt + JWT (`security.py`), centralized error mapping (`exceptions.py`), sliding-window rate limiter |
| Database | `app/db/` | Async Motor client (`mongodb.py`), 15-collection registry (`collections.py`), idempotent index setup (`indexes.py`) |
| Models | `app/models/` | Domain enums (`UserRole`, `AccountStatus`, `NGOVerificationStatus`, `DonationStatus`, `RequestStatus`, `DeliveryLifecycleStatus`) and MongoDB document builders (`user.py`, `redistribution.py`) |
| Schemas | `app/schemas/` | Strict Pydantic v2 input validation and secret-safe response contracts (`auth.py`, `stakeholder.py`, `redistribution.py`) |
| Services | `app/services/` | Business logic (auth, stakeholder profiles, storage service with magic-byte validation, `donation_service.py`, `allocation_service.py`, `delivery_service.py`, `matching_service.py` [`rule_based_v1`], `admin_monitoring_service.py`, admin governance & aggregations) |
| Controllers | `app/controllers/` | Request orchestration between route handlers and domain services |
| API & RBAC | `app/api/` | Versioned `/api/v1` routers (`donations.py`, `requests.py`, `allocations.py`, `ngos.py`, `volunteers.py`, `admin.py`, etc.) and reusable `get_current_user`, `require_roles`, and `require_approved_ngo` FastAPI dependencies |
| Future / Active AI & ML | `app/ml/` | Trained `GradientBoostingRegressor` demand forecaster (`dataset.py`, `trainer.py`, `forecaster.py`, `artifacts/demand_forecaster.joblib`) complementing `matching_service.py` (`rule_based_v1`) |

---

## 4. Frontend Layering (`frontend/src/`)

| Layer | Directory | Responsibility |
| :--- | :--- | :--- |
| Services | `src/services/` | Typed Axios instance (`apiClient.ts`) plus `authService.ts`, `stakeholderService.ts`, and `redistributionService.ts` |
| State | `src/context/` | `AuthContext` (JWT session + `/auth/me` hydration) and `ToastContext` (toast feedback) |
| Routing Guards | `src/components/routing/` | `ProtectedRoute` (authenticated check) and `RoleRoute` (RBAC role enforcement) |
| Layout & UI | `src/components/layout/`, `common/`, `dashboard/`, `forecast/`, `tracking/` | Dual layout switcher (`WebsiteLayout` for web, `MobileAppShell` for Capacitor Android), `LocationPicker`, `DashboardMap`, `LiveDeliveryMap`/`LiveTrackingPanel`, `DemandForecastPanel`, `AdminForecastOverview`, `EcoBot` |
| Pages | `src/pages/` | Public (`/`, `/about`, `/how-it-works`, `/login`, `/register`), Donor (`/donor/dashboard`, `/donor/donations/new`, `/donor/donations`, `/donor/donations/:donationId`), NGO (`/ngo/dashboard`, `/ngo/browse`, `/ngo/requests`, `/ngo/deliveries`), Volunteer (`/volunteer/dashboard`, `/volunteer/tasks`), Admin (`/admin/dashboard`, `/admin/operations`, `/admin/ngos/*`, `/admin/users`), 403/404 |

---

## 5. Deployment Topology

- **Frontend (Vercel)**: Static SPA build (`npm run build`) with `frontend/vercel.json` rewrite rules for React Router client-side routing and `VITE_API_BASE_URL` pointing to the Render API.
- **Backend (Render)**: Python FastAPI service started via `uvicorn app.main:app --host 0.0.0.0 --port $PORT` inside `api/`.
- **Database (MongoDB Atlas)**: Managed Atlas cluster connected over `mongodb+srv://` TLS using environment variables.
