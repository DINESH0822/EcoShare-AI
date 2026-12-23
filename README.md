# EcoShare AI — AI-Powered Food Waste Management and Redistribution System

**EcoShare AI** is a full-stack food waste management and redistribution platform built with **React + Vite + TypeScript + Tailwind CSS**, **Python + FastAPI**, and **MongoDB Atlas**. It connects **Food Donors** (hotels, restaurants, caterers, function halls, hostels, and individual homes), **Verified NGOs & Charitable Organizations**, **Volunteers**, and **Platform Administrators** to rescue safe, untouched surplus food and coordinate end-to-end delivery to communities in need.

> **Repository Structure Note**: The active platform lives in [`api/`](api/) (FastAPI + scikit-learn + MongoDB Atlas backend) and [`frontend/`](frontend/) (React + TypeScript + Tailwind CSS website and Capacitor Android mobile app). Earlier prototype directories ([`backend/`](backend/) and [`ecoshare-frontend/`](ecoshare-frontend/)) and [`docs/legacy-readme.md`](docs/legacy-readme.md) are preserved for reference only.

---

## 1. Project Overview

Every day, significant quantities of edible surplus food are discarded by commercial kitchens, events, institutions, and households, while charitable trusts, shelters, orphanages, old-age homes, and community kitchens face unpredictable food shortages. EcoShare AI bridges this coordination gap through role-isolated workflows:

- **Donors** publish structured surplus food listings with food category, quantity, preparation/expiry timestamps, storage requirements, pickup instructions, and photos.
- **Approved NGOs** browse available donations, submit urgent or partial quantity requests, confirm deliveries, and log beneficiary distributions.
- **Volunteers** accept open rescue pickups or receive assignments and update real-time delivery status milestones.
- **Administrators** verify NGO registrations, govern user accounts, and monitor platform-wide operations and audit trails.

---

## 2. Problem Statement

1. **Multi-Source Food Waste**: Edible surplus food from restaurants, hotels, catering services, marriage/function halls, college/school hostels, and households often goes unused after meal service or events.
2. **Donor–NGO Discovery Gap**: Food donors lack a trusted, real-time channel to identify verified receiving organizations with matching capacity and storage facilities.
3. **Pickup & Logistics Friction**: Coordinating timely collection before food spoils requires clear volunteer dispatch, status tracking, and handoff accountability.
4. **Food Safety & Traceability**: Safe redistribution requires tracking preparation/expiry times, storage conditions, and verified NGO receipt rather than informal ad-hoc handoffs.

---

## 3. Project Objectives

- Establish a secure, role-based web platform with **JWT authentication** and **bcrypt** password hashing.
- Enforce **Admin NGO verification** (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`) before NGOs can request surplus food.
- Digitize the complete food redistribution lifecycle from donation creation and atomic partial/full allocation to volunteer delivery and beneficiary distribution logging.
- Provide transparent, explainable **rule-based NGO matching** (`rule_based_v1`) as a deterministic foundation ahead of trained ML models.
- Maintain a clean, accessible light mint and emerald-green UI featuring an automated 2.5D food rescue journey overview on all role dashboards.

---

## 4. Key Features

- **Role-Based Authentication & Security**: HS256 JWT access tokens, bcrypt password hashing, sliding-window auth rate limiting, and FastAPI RBAC dependencies (`get_current_user`, `require_roles`, `require_approved_ngo`).
- **NGO Verification & Governance**: Multi-NGO onboarding with supporting document/logo uploads (magic-byte validated), Admin approval/rejection with mandatory reasons, account suspension, and immutable `audit_logs`.
- **Food Donation Management**: Donor CRUD, image upload (`api/uploads/`), automatic expiry refresh, and lifecycle tracking (`AVAILABLE` → `PARTIALLY_ALLOCATED` / `ALLOCATED` → `IN_DELIVERY` → `COMPLETED` / `EXPIRED` / `CANCELLED`).
- **Atomic Partial & Full Allocations**: Approved NGOs submit requests (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`); Donor approval uses atomic MongoDB `find_one_and_update` (`remaining_quantity >= alloc_qty`) to prevent over-allocation.
- **Volunteer Dispatch & Delivery Tracking**: Volunteer pool browsing, self-acceptance of open tasks, Donor/Admin volunteer assignment, strict state-machine transitions (`ASSIGNED` → `ACCEPTED` → `PICKUP_IN_PROGRESS` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED` → `CONFIRMED_BY_NGO`), NGO receipt confirmation, and beneficiary `distribution_records`.
- **Rule-Based Matching & Persistent Notifications**: Explainable `0–100` match scoring (`matching_service.py`) and MongoDB-backed in-app `notifications` across workflow events.
- **Animated 2.5D Food Rescue Story**: Continuous looping 2.5D motion-graphics story embedded at the top of all four web dashboards (`RescueHeroBanner.tsx`), illustrating multi-source donors, hygienic packaging, motorcycle pickup/delivery, independent NGO receipt, and community distribution.
- **Interactive Maps & Geolocation**: Leaflet + OpenStreetMap `LocationPicker` (GPS detection, Nominatim search, draggable pins) on Donor, NGO, Volunteer profiles and donation creation, plus real-DB `DashboardMap` across role dashboards.
- **Live Swiggy/Blinkit-Style GPS & WebSocket Delivery Tracking**: Authenticated REST + WebSocket (`/api/v1/tracking/*`, `/api/v1/ws/tracking/*`) streaming real device GPS updates with animated scooter marker heading rotation, smooth `requestAnimationFrame` interpolation, GPS breadcrumb trail, leg-aware OSRM road routing (`Rider -> Pickup` vs `Rider -> NGO Drop`), live speed (`km/h`), and live payload throughput (`kg/hr`).
- **Role-Aware EcoBot Assistant**: Floating web assistant and Android top-bar sheet (`/api/v1/chatbot/query`) delivering permission-scoped guidance and navigation shortcuts.
- **Real AI/ML 7-Day NGO Demand Forecasting (Stage 8)**: Time-split trained `GradientBoostingRegressor` (`api/app/ml/`) predicting 7-day NGO demand (`kg` and meal equivalents) across all 7 food categories with cold-start data-availability indicators and NGO/Admin dashboard charts.
- **Dual Website + Native Android Experience**: Responsive desktop sidebar (`WebsiteLayout`) in browsers and native Android mobile shell (`MobileAppShell` + `@capacitor/app` back-button handling + custom launcher icon/splash + GPS permissions in `AndroidManifest.xml`) inside Capacitor Android.

---

## 5. User Roles

| Role | Registration | Key Permissions & Capabilities |
| :--- | :--- | :--- |
| **Donor** | Public (`/register`) | Manage donor profile; create/edit/cancel food donations; upload food photos; review ranked NGO requests; approve (partial/full) or reject requests; assign active volunteers; view donor metrics. |
| **NGO** | Public (`/register`, starts `PENDING_VERIFICATION`) | Upload registration docs & logo; view verification status; once **Approved**, browse available donations, submit/cancel requests, confirm delivery receipt, and record beneficiary distributions. |
| **Volunteer** | Public (`/register`) | Manage availability (`AVAILABLE`, `BUSY`, `UNAVAILABLE`), transport type, capacity, and service areas; accept open tasks; update pickup and delivery status transitions. |
| **Admin** | CLI-provisioned (`api/scripts/provision_accounts.py`) | View platform aggregations; approve/reject/suspend NGOs; activate/suspend user accounts; monitor all donations, requests, allocations, deliveries, and audit logs. |

---

## 6. Complete Project Workflow

All core operational steps below are implemented in `api/` and `frontend/`:

1. **Donor Registers & Creates a Food Donation**: Authenticated Donor submits surplus food details, storage type, pickup address, and optional photo.
2. **Verified NGOs Browse Available Donations**: Approved NGOs filter active listings by food category, dietary type, city, and expiry window.
3. **NGOs Submit Food Requests**: NGOs request full or partial quantities with urgency (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); duplicate pending requests are prevented.
4. **Donor Reviews & Approves/Rejects Requests**: Requests are ranked using `rule_based_v1` match scores; Donor approves (full or partial) or rejects with reason.
5. **Approved Food Allocations Are Recorded**: Atomic MongoDB update decrements `remaining_quantity` and creates an `allocations` document plus an unassigned `volunteer_tasks` record.
6. **Volunteers Handle Pickup & Delivery**: Donors/Admins assign an active volunteer or a volunteer self-accepts the open task, then progresses through pickup and transit milestones.
7. **NGO Confirms Receipt**: Receiving NGO verifies delivered quantity and condition, writing to `delivery_records` and advancing task status to `CONFIRMED_BY_NGO`.
8. **NGO Records Beneficiary Distribution**: NGO logs beneficiaries/meals served in `distribution_records` and marks the parent donation `COMPLETED` once fulfilled.

> **Active ML & Real-Data Scope**: Stage 8 supervised ML demand forecasting (`GradientBoostingRegressor`) is trained on a clearly labelled synthetic development panel (`synthetic_dev_v1`) while real MongoDB Atlas history accumulates (`1` active redistribution day recorded so far). Live forecasts automatically report `INSUFFICIENT_REAL_HISTORY`, `LIMITED_REAL_HISTORY`, or `SUFFICIENT_REAL_HISTORY` for transparency.

---

## 7. Technology Stack

| Layer | Technologies Used in Active Application (`api/` & `frontend/`) |
| :--- | :--- |
| **Frontend & Mobile** | React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router v7, Axios, Lucide React, Leaflet + OpenStreetMap, Capacitor Android (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`) |
| **Backend** | Python 3.12, FastAPI, Pydantic v2, pydantic-settings, Uvicorn, WebSockets, Motor, PyMongo, PyJWT, bcrypt, python-multipart |
| **Database** | MongoDB Atlas (`ecoshare_ai` database, 16 indexed collections including `delivery_locations` and `demand_history`) |
| **AI / ML** | Rule-based NGO matching (`api/app/services/matching_service.py` / `rule_based_v1`) + Stage 8 `scikit-learn` / `pandas` / `numpy` / `joblib` 7-day NGO demand forecaster (`GradientBoostingRegressor` in `api/app/ml/`) |
| **Testing & Lint** | `pytest`, `pytest-asyncio`, `httpx`, TypeScript (`tsc -b`), ESLint, Gradle Android Debug APK build |
| **Deployment Targets** | Vercel (Frontend), Render (Backend), MongoDB Atlas (Database), Android APK |

---

## 8. System Architecture

The active platform separates the React SPA (`frontend/`) from the layered FastAPI service (`api/`) and MongoDB Atlas persistence:

```mermaid
flowchart LR
    U["Users: Donor, NGO, Volunteer, Admin"] --> FE["React + Vite + TypeScript SPA (frontend/)"]
    FE -->|"HTTPS + JWT Bearer (/api/v1)"| API["FastAPI App (api/app/main.py)"]
    API --> RBAC["JWT & RBAC Guards (dependencies.py)"]
    RBAC --> SVC["Domain Services (auth, stakeholder, donation, allocation, delivery, admin)"]
    SVC --> MATCH["Rule-Based Matching (matching_service.py / rule_based_v1)"]
    SVC --> STORE["Local Upload Storage (storage_service.py -> api/uploads/)"]
    SVC --> DB[("MongoDB Atlas: ecoshare_ai (15 collections)")]
    ML["Future Trained ML Layer (api/app/ml/)"] -.->|"Planned Phase 6"| SVC
```

See [`docs/architecture.md`](docs/architecture.md) and [`docs/database-design.md`](docs/database-design.md) for detailed layer and collection specifications.

---

## 9. Project Folder Structure

```text
EcoShare-AI/
├── api/                                  # Active FastAPI + MongoDB Atlas backend
│   ├── .env.example                      # Safe environment variable template
│   ├── pytest.ini                        # Pytest configuration
│   ├── requirements.txt                  # Python dependencies
│   ├── scripts/
│   │   └── provision_accounts.py         # CLI tool to provision Admin / test accounts
│   ├── app/
│   │   ├── main.py                       # FastAPI app factory & lifespan DB hooks
│   │   ├── api/
│   │   │   ├── dependencies.py           # JWT auth & RBAC dependencies
│   │   │   └── v1/
│   │   │       ├── router.py             # /api/v1 router registry
│   │   │       └── routes/               # health, auth, donors, ngos, volunteers, admin, donations, requests, allocations, notifications
│   │   ├── controllers/                  # Request/response orchestration
│   │   ├── core/                         # config, logging, security, exceptions, rate_limiter
│   │   ├── db/                           # mongodb.py, collections.py, indexes.py
│   │   ├── ml/                           # Extension boundary for future trained ML models
│   │   ├── models/                       # user.py, redistribution.py
│   │   ├── schemas/                      # auth.py, stakeholder.py, redistribution.py
│   │   └── services/                     # auth, stakeholder, storage, donation, allocation, delivery, matching, admin_monitoring
│   └── tests/                            # Automated pytest suite (Phases 1–5)
├── frontend/                             # Active React + TypeScript + Vite + Tailwind frontend
│   ├── .env.example                      # Frontend API URL template
│   ├── package.json
│   ├── vercel.json                       # Vercel SPA rewrite configuration
│   └── src/
│       ├── App.tsx                       # Role-protected route definitions
│       ├── index.css                     # Tailwind CSS + 2.5D story keyframes
│       ├── components/                   # common/, dashboard/ (incl. rescue-story/), layout/, routing/
│       ├── context/                      # AuthContext.tsx, ToastContext.tsx
│       ├── pages/                        # Public, Donor, NGO, Volunteer, Admin pages
│       ├── services/                     # apiClient.ts, authService.ts, stakeholderService.ts, redistributionService.ts
│       ├── types/                        # auth.ts, phase2.ts, redistribution.ts
│       └── utils/
├── docs/                                 # Technical & roadmap documentation
│   ├── api-documentation.md
│   ├── architecture.md
│   ├── database-design.md
│   ├── development-roadmap.md
│   ├── legacy-readme.md
│   └── phase-2-implementation.md
├── backend/                              # Preserved legacy Express.js + ML prototype
├── ecoshare-frontend/                    # Preserved legacy React JSX prototype
├── .gitignore
└── README.md
```

---

## 10. AI and Machine Learning

EcoShare AI clearly distinguishes deterministic heuristics from trained ML models:

| Capability | Current Status | Implementation Details |
| :--- | :--- | :--- |
| **NGO Match Scoring** | **Implemented (Rule-Based)** | `api/app/services/matching_service.py` (`engine: "rule_based_v1"`) computes a transparent `0–100` score and reason list using Haversine distance/city alignment, food category fit, storage capability, remaining NGO capacity, expiry urgency, and request urgency. |
| **Expiry Prioritization** | **Implemented (Rule-Based)** | `compute_expiry_urgency()` classifies donations by hours remaining before expiry (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`). |
| **7-Day NGO Food Demand Forecasting (Stage 8)** | **Implemented (`scikit-learn`)** | `api/app/ml/` (`dataset.py`, `trainer.py`, `forecaster.py`) trains & compares `HistoricalAverageBaseline`, `RandomForestRegressor`, and `GradientBoostingRegressor` using `27` leak-free causal features (`requested`, `received`, and `distributed` kept strictly separate) with chronological 7-day-purged splits (`MAE = 11.46 kg/7d`, `RMSE = 24.24 kg/7d` — `19.57%` lower MAE and `20.01%` lower RMSE vs baseline). Served via `/api/v1/ai/forecast/ngo/{ngo_id}`, `/api/v1/ai/forecast/summary`, and `/api/v1/ai/model/metrics`. |
| **Training Provenance Disclosure** | **Transparent Hybrid** | Trained on `synthetic_dev_v1` (`27,636` supervised rows across 12 NGOs × 365 days) while reading live MongoDB Atlas history at inference time and surfacing cold-start indicators until multi-week live distributions accumulate. |

---

## 11. Backend Installation (`api/`)

Run the following commands in **Windows PowerShell** from the repository root:

```powershell
cd api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

1. Configure `api/.env` with your MongoDB Atlas URI, JWT secret, and CORS origin (see [Environment Variables](#13-environment-variables)).
2. Optional — provision an Admin account (public registration blocks `ADMIN`):
   ```powershell
   .\.venv\Scripts\python.exe scripts\provision_accounts.py
   ```
3. Start the FastAPI development server:
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
   ```

---

## 12. Frontend Installation (`frontend/`)

From the repository root (or inside `frontend/`):

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --port 5173
```

The React application runs at `http://localhost:5173` (or `http://127.0.0.1:5173`).

---

## 13. Environment Variables

### Backend (`api/.env` — reference [`api/.env.example`](api/.env.example))

| Variable | Description | Safe Placeholder Example |
| :--- | :--- | :--- |
| `APP_NAME` | Application display name | `"EcoShare AI API"` |
| `APP_ENV` | Runtime environment (`development` / `production`) | `development` |
| `APP_VERSION` | API version label | `1.0.0` |
| `DEBUG` | FastAPI debug flag | `false` |
| `API_V1_PREFIX` | Versioned API prefix | `/api/v1` |
| `HOST` / `PORT` | Server bind host and port | `0.0.0.0` / `8000` |
| `LOG_LEVEL` | Python logging level | `INFO` |
| `MONGODB_URI` | MongoDB Atlas SRV connection string | `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority` |
| `MONGODB_DB_NAME` | MongoDB database name | `ecoshare_ai` |
| `JWT_SECRET_KEY` | Strong random secret (min 32+ chars) | `replace_with_a_cryptographically_random_secret` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Token expiry in minutes | `60` |
| `BCRYPT_ROUNDS` | Bcrypt work factor | `12` |
| `AUTH_RATE_LIMIT_REQUESTS` / `AUTH_RATE_LIMIT_WINDOW_SECONDS` | Auth endpoint rate limit settings | `15` / `60` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `STORAGE_BACKEND` / `STORAGE_LOCAL_DIR` | Upload storage mode and local folder | `local` / `uploads` |
| `MAX_IMAGE_UPLOAD_BYTES` / `MAX_DOCUMENT_UPLOAD_BYTES` | Upload size caps | `2097152` / `5242880` |

### Frontend (`frontend/.env` — reference [`frontend/.env.example`](frontend/.env.example))

| Variable | Description | Safe Placeholder Example |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | FastAPI `/api/v1` base URL | `http://localhost:8000/api/v1` |

> **Security Reminder**: Never commit `.env` or `api/.env` files, database passwords, or JWT secrets to Git.

---

## 14. API Documentation

When the FastAPI backend is running locally on port `8000`, interactive OpenAPI documentation is available at:

- **Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`

For a full endpoint summary across authentication, stakeholder profiles, donations, requests, allocations, volunteer tasks, NGO deliveries, notifications, and admin monitoring, see [`docs/api-documentation.md`](docs/api-documentation.md).

---

## 15. Testing

### Available Automated Commands

- **Backend Integration & Workflow Tests** (requires MongoDB Atlas access configured in `api/.env`):
  ```powershell
  api\.venv\Scripts\python.exe -m pytest api/tests -v
  ```
  Covers Phase 1 (`test_phase1_foundation.py`), Phase 2 (`test_phase2_stakeholders.py`), and Phases 3–5 (`test_phase3_5_redistribution.py`).
- **Frontend TypeScript Check & Production Build**:
  ```powershell
  npm --prefix frontend run build
  ```
- **Frontend ESLint**:
  ```powershell
  npm --prefix frontend run lint
  ```

---

## 16. Deployment

Target production deployment topology:

- **Database**: MongoDB Atlas (`ecoshare_ai` cluster)
- **Backend (`api/`)**: Render Python Web Service (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`)
- **Frontend (`frontend/`)**: Vercel Static SPA (`npm run build` with `frontend/vercel.json` client-side routing rewrites and `VITE_API_BASE_URL` pointing to the Render service)

> **Deployment Status**: Deployment configuration (`frontend/vercel.json`, `api/.env.example`) is in place; live production deployment of the `api/` + `frontend/` Phase 2–5 build on Render and Vercel is **pending** final environment setup.

---

## 17. Screenshots

*Screenshots of the updated Phase 2–5 dashboards and 2.5D animated food rescue hero will be added here after local browser capture.*

| View | Status |
| :--- | :--- |
| Public Landing & Login Pages (Light Eco-Green Theme) | *Placeholder — capture from `http://localhost:5173/`* |
| Donor / NGO / Volunteer / Admin Dashboards with 2.5D Rescue Story | *Placeholder — capture from `http://localhost:5173/login`* |
| Donation Creation, NGO Request Ranking & Volunteer Delivery Views | *Placeholder — capture from role workspaces* |

---

## 18. Current Project Status

- **Implemented (Phases 1–8)**:
  - **Phase 1–2**: FastAPI + Motor + MongoDB Atlas (`16` indexed collections), JWT/bcrypt auth, RBAC, rate limiting, multi-NGO verification, audit logs, and validated file uploads.
  - **Phases 3–5**: Full donation lifecycle, atomic partial/full allocations, volunteer assignment & delivery state machine, NGO receipt confirmation, beneficiary distributions, persistent notifications, and admin monitoring.
  - **Stage 6–7 (Maps, Tracking, EcoBot & Android)**: Leaflet/OpenStreetMap `LocationPicker` and `DashboardMap`, rule-based recommendations, EcoBot chatbot, REST + WebSocket real-GPS Swiggy/Blinkit-style scooter tracking with OSRM routes & live throughput, and native Capacitor Android app (`MobileAppShell`, branding, GPS permissions, debug APK).
  - **Stage 8 (Real AI/ML Demand Forecasting)**: Non-leakage dataset pipeline, chronological model benchmarking (`GradientBoostingRegressor`), authenticated `/api/v1/ai/*` endpoints, and responsive SVG forecast cards on NGO and Admin dashboards (website + Android).
- **Verified Checks**: `22/22` backend `pytest` tests, ESLint (`0` errors), Vite production build, Capacitor sync, and Android Gradle `assembleDebug`.
- **Production Hardening Notes**: Live Render/Vercel deployments sync from GitHub `main`; uploaded media on Render free-tier uses ephemeral disk unless configured with cloud object storage, and the ML model will benefit from retraining once multi-week live MongoDB distributions accumulate.

---

## 19. Future Enhancements

- Train and evaluate `scikit-learn` spoilage-risk and regional demand-forecasting models using collected `demand_history` data.
- Add volunteer route optimization and proximity-based dispatch recommendations.
- Integrate external email/SMS/push notifications alongside in-app MongoDB notifications.
- Add route-level code splitting (`React.lazy`) in `frontend/src/App.tsx` to reduce initial JS chunk size.
- Add exportable CSV/PDF impact reports and automated end-to-end Playwright browser tests.

---

## 20. Contribution and License

### Contributing
1. Fork or branch from the active development branch (`phase-2-implementation`).
2. Keep backend (`api/`) and frontend (`frontend/`) changes modular, typed, and covered by `pytest` / `tsc` / `eslint`.
3. Never commit `.env` files, credentials, or local `uploads/` data.
4. Open a pull request describing your changes and verification results.

### License
No license has been specified for this repository.
