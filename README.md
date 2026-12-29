# EcoShare AI — Intelligent Food Waste Management and Redistribution System

**EcoShare AI** is a full-stack food rescue, redistribution logistics, and demand-forecasting platform built with **React + Vite + TypeScript + Tailwind CSS + Framer Motion**, **Capacitor Android**, **Python + FastAPI**, and **MongoDB Atlas**. It connects **Food Donors** (restaurants, hotels, caterers, function halls, hostels, and individuals), **Verified NGOs & Charitable Organizations**, **Volunteers**, and **Platform Administrators** to rescue safe surplus food and coordinate end-to-end delivery.

> **Repository Structure Note**: The active platform lives in [`api/`](api/) (FastAPI + scikit-learn + MongoDB Atlas backend), [`frontend/`](frontend/) (React + TypeScript + Tailwind CSS web platform and Capacitor Android mobile app in `frontend/android/`), and [`docs/`](docs/) (technical architecture and stage documentation). Historical legacy prototypes and superseded draft modules have been cleaned from the repository.

---

## 1. Project Overview

Every day, edible surplus food is discarded by commercial kitchens, events, institutions, and households, while charitable trusts, shelters, orphanages, and community kitchens face unpredictable shortages. EcoShare AI bridges this coordination gap through role-isolated workflows:

- **Donors** publish structured surplus food listings with food category, quantity, availability/expiry windows, storage requirements, GPS coordinates, and photos.
- **Approved NGOs** discover available donations, submit urgent or partial quantity requests, confirm deliveries, record beneficiary distributions, and inspect 7-day AI demand forecasts.
- **Volunteers** accept open rescue pickups or assigned tasks, update pickup/delivery milestones, and stream live GPS tracking updates.
- **Administrators** verify NGO applications, govern user accounts, inspect demand forecasts, and monitor platform-wide operations and immutable audit trails.

---

## 2. Problem Statement

1. **Multi-Source Food Waste**: Edible surplus food from restaurants, hotels, catering services, events, hostels, and households frequently goes unused after service hours.
2. **Donor–NGO Discovery Gap**: Food donors lack a trusted, real-time channel to match with verified recipient NGOs whose storage and daily meal capacity fit the batch.
3. **Pickup & Logistics Friction**: Coordinating time-sensitive pickups before spoilage requires reliable volunteer assignment, live delivery visibility, and verifiable handoff tracking.
4. **Food Safety & Traceability**: Safe redistribution requires tracking availability/expiry times, storage requirements, and verified NGO receipt rather than informal handoffs.

---

## 3. Project Objectives

- Establish a secure web and Android platform with **role-locked JWT authentication** and **bcrypt** password hashing.
- Enforce **Admin NGO verification** (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`) before NGOs can browse or request surplus food.
- Digitize the end-to-end redistribution lifecycle from donation listing and atomic partial/full allocation to live GPS volunteer delivery and beneficiary distribution logging.
- Combine transparent **rule-based NGO matching** (`rule_based_v1`) with **Stage 8 supervised ML demand forecasting** (`GradientBoostingRegressor`).
- Deliver a restrained, commercial-grade **emerald, charcoal, and neutral** UI across web and Android, featuring a branded mobile launch reveal and animated 4-portal sign-in flows.

---

## 4. Key Features

### Implemented Features
- **Premium Mobile Opening Experience**: Native Android OS splash (`Theme.SplashScreen`) handing off into a once-per-session Framer Motion reveal ([`MobileLaunchTransition.tsx`](frontend/src/mobile/components/MobileLaunchTransition.tsx)) with a `180ms` WebView settle delay, calibrated concentric ring sweep, wordmark reveal, directional gradient depth, tap-to-skip, and `prefers-reduced-motion` compliance, transitioning into [`MobileWelcomePage.tsx`](frontend/src/mobile/pages/auth/MobileWelcomePage.tsx).
- **Animated Authentication Screens (Web & Android)**: Synchronized Framer Motion transitions across both desktop ([`LoginPage.tsx`](frontend/src/pages/LoginPage.tsx)) and mobile ([`MobileLoginPage.tsx`](frontend/src/mobile/pages/auth/MobileLoginPage.tsx)) with portal-distinct headers and authority panels for **Donor**, **NGO**, **Volunteer**, and **Admin**, gliding `layoutId` role tabs, focus transitions, animated alert banners, password toggle crossfades, and loading/verified feedback.
- **Role-Based Authentication & Security**: HS256 JWT tokens, bcrypt hashing, sliding-window auth rate limiting, role-locked login (`expected_role` on `/donor/login`, `/ngo/login`, `/volunteer/login`, `/admin/login`), and FastAPI RBAC guards (`get_current_user`, `require_roles`, `require_approved_ngo`).
- **NGO Verification & Governance**: Multi-NGO onboarding with magic-byte-validated document/logo uploads, Admin approval/rejection with mandatory reasons, account suspension, and `audit_logs`.
- **Food Donation Management & Atomic Allocations**: Donor CRUD, automatic expiry checks, and atomic MongoDB `find_one_and_update` (`remaining_quantity >= alloc_qty`) reservation preventing over-allocation across partial or full approvals.
- **Live Delivery Tracking, Server Route Cache, Geofencing & SLA Alerts**: Authenticated endpoints (`/api/v1/tracking/*`, `/api/v1/tracking/{allocation_id}/route`, and `/api/v1/ws/tracking/*`) combining 45s cached OSRM road routing + Haversine fallback, `≤150m` pickup/NGO geofence arrival detection, food-expiry SLA delay alerts, animated scooter heading marker, GPS breadcrumbs, live speed (`km/h`), and payload throughput (`kg/hr`).
- **Interactive Maps & Geolocation**: Leaflet + OpenStreetMap `LocationPicker` (GPS detection, Nominatim search, draggable pins) and role-scoped `DashboardMap` visualizations.
- **Rule-Based NGO Matching & Live Notification WebSockets**: Explainable `0–100` match scoring (`matching_service.py` / `rule_based_v1`) plus MongoDB `notifications` pushed in real time over authenticated `WS /api/v1/ws/notifications`.
- **Context-Aware EcoBot & Confirmation-Gated Action Agent**: Floating desktop widget and Android top-bar sheet backed by `/api/v1/chatbot/*` (`/query`, SSE `/stream`, `/session`, `/session/reset`, `/actions/{id}/confirm`, `/actions/{id}/cancel`), MongoDB `chat_sessions` / `chat_messages` / `agent_action_proposals`, multi-key API rotation + backup provider failover (`LLM_API_KEYS`, `LLM_FALLBACK_*`), automatic `Rule Mode · Live Data` fallback, and interactive Confirm/Cancel cards for role-authorized operations.
- **Protected NGO Documents & Auto Funnel Demand Capture**: Owner-NGO / Admin RBAC enforcement on private `/api/v1/files/ngo_documents/*` uploads and automatic UTC daily `demand_history` accumulation across requests, allocations, receipts, and beneficiary distributions.
- **AI Food Demand Forecasting (`scikit-learn`)**: Stage 8 `GradientBoostingRegressor` predicting 7-day NGO food demand (`kg` and meal equivalents) across 7 categories with cold-start history badges on NGO and Admin dashboards.
- **Dual Website + Native Android Shell**: Desktop sidebar experience ([`WebsiteLayout.tsx`](frontend/src/components/layout/WebsiteLayout.tsx)) in browsers and mobile shell ([`MobileAppShell.tsx`](frontend/src/mobile/layouts/MobileAppShell.tsx)) with bottom navigation, safe-area support, and `@capacitor/app` back-button handling on Capacitor Android.
- **Animated 2.5D Food Rescue Story**: Looping SVG/CSS rescue journey visualization embedded across role dashboards ([`RescueHeroBanner.tsx`](frontend/src/components/dashboard/RescueHeroBanner.tsx)).

---

## 5. User Roles

| Role | Registration & Sign-In | Key Permissions & Capabilities |
| :--- | :--- | :--- |
| **Donor** | Public (`/donor/register`, `/donor/login`) | Manage donor profile & pickup GPS; create/edit/cancel donations; upload food photos; review `rule_based_v1` ranked NGO requests; approve/reject claims; assign volunteers; track deliveries. |
| **NGO** | Public (`/ngo/register`, starts `PENDING`; `/ngo/login`) | Upload registration docs & logo; view verification status; once **Approved**, browse donations, submit/cancel requests, view live incoming tracking & 7-day ML forecasts, confirm receipt, and log beneficiary distributions. |
| **Volunteer** | Public (`/volunteer/register`, `/volunteer/login`) | Set availability (`AVAILABLE`, `BUSY`, `UNAVAILABLE`), transport type, capacity, and GPS coordinates; accept open pickup tasks; update milestone transitions; stream live GPS telemetry. |
| **Admin** | CLI-provisioned (`api/scripts/provision_accounts.py`; `/admin/login`) | View platform KPIs & 7-day demand summaries; approve/reject/suspend NGOs; activate/suspend user accounts; monitor platform-wide donations, requests, allocations, live tracking, and audit logs. |

---

## 6. Complete Project Workflow

1. **Donor Registers & Lists Surplus Food**: Authenticated Donor creates a food listing with category, quantity, expiry window, storage requirement, pickup location, and optional image.
2. **Verified NGOs Discover Available Food**: Admin-approved NGOs filter non-expired listings with remaining quantity by category, dietary type, city, and rule-based compatibility preview.
3. **NGOs Submit Food Requests**: NGOs request full or partial quantities with urgency (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
4. **Donor Approves or Rejects Requests**: Only the owning Donor approves (partial/full) or rejects incoming NGO requests, atomically decrementing `remaining_quantity` and creating an `allocations` document + `volunteer_tasks` pool entry.
5. **Volunteer Dispatch & Live GPS Tracking**: Volunteers claim open allocations or receive assignments, advance through pickup/in-transit statuses, and broadcast real GPS coordinates via REST/WebSocket to authorized Donor, NGO, and Admin viewers.
6. **NGO Confirms Receipt & Beneficiary Distribution**: Receiving NGO records delivered/damaged quantities (`delivery_records`) and logs served meals to beneficiary groups (`distribution_records`), completing fulfilled donations.

---

## 7. Technology Stack

| Layer | Actual Dependencies Used in Active Application (`api/` & `frontend/`) |
| :--- | :--- |
| **Frontend Web UI** | React `^19.2.6`, Vite `^8.0.12`, TypeScript `~5.8.3`, Tailwind CSS `^4.3.1`, Framer Motion `^15.0.3`, React Router DOM `^7.18.0`, Axios `^1.18.0`, Lucide React `^1.25.0`, Leaflet `^1.9.4` + OpenStreetMap |
| **Android Mobile** | Capacitor `^9.1.1` (`@capacitor/core`, `@capacitor/android`, `@capacitor/app` `^9.0.2`), Gradle `9.8.2`, Android `BridgeActivity` + `EdgeToEdge`, native adaptive launcher icons & `Theme.SplashScreen` |
| **Backend API** | Python 3.12, FastAPI `0.141.1`, Uvicorn `0.52.1`, Pydantic `2.13.4`, pydantic-settings `2.14.2`, Motor `>=3.7.0`, PyMongo `>=4.11.0`, PyJWT `>=2.10.0`, bcrypt `>=4.3.0`, python-multipart `>=0.0.20`, httpx `>=0.28.1` |
| **Database** | MongoDB Atlas (`ecoshare_ai` database across `18` indexed collections) |
| **AI / ML** | Deterministic rule-based NGO matching (`rule_based_v1`) + `scikit-learn >=1.6.0`, `pandas >=2.2.0`, `numpy >=2.0.0`, `joblib >=1.4.0` (`GradientBoostingRegressor` in `api/app/ml/`) |
| **Quality & Testing** | `pytest >=9.0.0`, `pytest-asyncio >=0.25.0`, TypeScript (`tsc -b`), ESLint `^10.3.0` (`eslint-plugin-react-hooks`, `typescript-eslint`), Android Gradle `assembleDebug` |
| **Backend** | FastAPI + Motor + MongoDB Atlas (`20` collections incl. `revoked_tokens` TTL), GridFS uploads, JWT + role-lock, WebSocket handshake/close guards, trusted-proxy rate limiting |
| **Status Tracking** | See [`PROJECT_MASTER_PLAN.md`](PROJECT_MASTER_PLAN.md) for current architecture, security verification, Android/Gradle status, and deployment checklist |

---

## 8. System Architecture

The platform separates the React SPA / Capacitor WebView (`frontend/`) from the FastAPI service (`api/`) and MongoDB Atlas (`ecoshare_ai`):

```mermaid
flowchart LR
    WEB["Web Browser (Vercel SPA)"] -->|"HTTPS + JWT + WSS"| API["FastAPI App (api/app/main.py on Render)"]
    APK["Capacitor Android App (com.ecoshare.ai)"] -->|"CapacitorHttp + HTTPS/WSS"| API
    API --> RBAC["JWT, Rate Limiter & RBAC Guards (dependencies.py)"]
    RBAC --> SVC["Services (auth, stakeholder, donation, allocation, delivery, tracking, admin)"]
    SVC --> MATCH["Rule-Based Matching (matching_service.py / rule_based_v1)"]
    SVC --> ML["Stage 8 Demand Forecaster (api/app/ml / GradientBoostingRegressor)"]
    SVC --> BOT["EcoBot Orchestrator (chatbot_service.py + chatbot_tools.py)"]
    SVC --> DB[("MongoDB Atlas: ecoshare_ai (19 collections)")]
    LLM["OpenAI-Compatible Small LLM API"] -.->|"Optional when LLM_ENABLED=true"| BOT
```

See [`docs/architecture.md`](docs/architecture.md) and [`docs/database-design.md`](docs/database-design.md) for layered component and schema specifications.

---

## 9. Project Folder Structure

```text
EcoShare-AI/
├── frontend/                             # FRONTEND: React + TypeScript Web App (Vercel) & Capacitor Android
│   ├── .env.example                      # Frontend API base URL template
│   ├── capacitor.config.ts               # Capacitor config (com.ecoshare.ai, CapacitorHttp)
│   ├── package.json
│   ├── vercel.json                       # Vercel SPA rewrite configuration
│   ├── vite.config.ts                    # Vite + Tailwind v4 + motion-vendor chunk splitting
│   ├── android/                          # Native Android Gradle project & resources
│   │   └── app/src/main/
│   │       ├── AndroidManifest.xml       # Permissions & splash launcher theme
│   │       ├── java/com/ecoshare/ai/MainActivity.java
│   │       └── res/                      # Adaptive launcher icons, splash screens, styles.xml
│   └── src/
│       ├── App.tsx                       # MotionConfig + lazy-loaded Web & Native Mobile router trees
│       ├── index.css                     # Tailwind CSS + safe-area helpers + motion keyframes
│       ├── components/                   # common/, dashboard/, layout/, tracking/, EcoBot.tsx, EcoBotMarkdown.tsx, LocationPicker.tsx, DashboardMap.tsx
│       ├── context/                      # AuthContext.tsx, ToastContext.tsx
│       ├── mobile/                       # MobileAppShell, MobileLaunchTransition, welcome & role auth screens
│       ├── pages/                        # Web Landing, animated LoginPage, RegisterPage & role dashboards
│       ├── services/                     # apiClient.ts, authService.ts, stakeholderService.ts, redistributionService.ts, notificationSocket.ts, trackingSocket.ts, forecastService.ts
│       ├── shared/                       # hooks/, motion/tokens.ts, utils/platform.ts
│       ├── types/                        # auth.ts, phase2.ts, redistribution.ts, forecast.ts
│       └── utils/
├── api/                                  # BACKEND: FastAPI + MongoDB Atlas + Stage 8 ML (Render Root Directory: api)
│   ├── .env.example                      # Safe backend & multi-key LLM environment template
│   ├── pytest.ini                        # Pytest asyncio configuration
│   ├── requirements.txt                  # Python dependencies
│   ├── scripts/
│   │   └── provision_accounts.py         # CLI tool to provision Admin / test accounts
│   ├── app/
│   │   ├── main.py                       # FastAPI app factory, CORS & lifespan DB indexes
│   │   ├── api/
│   │   │   ├── dependencies.py           # JWT auth, WebSocket auth & RBAC dependencies
│   │   │   └── v1/
│   │   │       ├── router.py             # /api/v1 & /ws route aggregation
│   │   │       └── routes/               # health, auth, users, donors, ngos, volunteers, admin, donations, requests, allocations, notifications, files, chatbot, ai_forecast, tracking
│   │   ├── controllers/                  # Request/response controllers
│   │   ├── core/                         # config, logging, security, exceptions, rate_limiter
│   │   ├── db/                           # mongodb.py, collections.py, indexes.py
│   │   ├── ml/                           # dataset.py, trainer.py, forecaster.py, artifacts/
│   │   ├── models/                       # common.py, user.py, redistribution.py
│   │   ├── schemas/                      # auth.py, phase2.py, health.py, redistribution.py, ai_forecast.py
│   │   └── services/                     # domain services, matching_service.py, tracking_service.py, routing_service.py, demand_history_service.py, ws_manager.py, chatbot_service.py, chatbot_tools.py, chatbot_actions.py, chatbot_prompts.py, llm_client.py
│   └── tests/                            # Automated pytest suites
├── docs/                                 # OTHER RELATED: Architecture, API, Database Docs & Presentation (.pptx)
├── .gitignore
└── README.md
```

---

## 10. AI and Machine Learning

EcoShare AI clearly distinguishes deterministic rules, implemented supervised ML, and planned AI work:

| Capability | Current Status | Implementation Details |
| :--- | :--- | :--- |
| **NGO Match Scoring** | **Implemented (Rule-Based)** | `api/app/services/matching_service.py` (`engine: "rule_based_v1"`) computes an explainable `0–100` score and reason list using Haversine distance/city alignment, food category fit, storage capability, remaining NGO capacity, and urgency. |
| **7-Day NGO Food Demand Forecasting (Stage 8)** | **Implemented (`scikit-learn`)** | `api/app/ml/` benchmarks `HistoricalAverageBaseline`, `RandomForestRegressor`, and `GradientBoostingRegressor` on `27` leak-free causal features with chronological 7-day-purged splits (`MAE = 11.46 kg/7d`, `RMSE = 24.24 kg/7d` on `synthetic_dev_v1`, `27,636` rows across 12 NGOs × 365 days). Served via `/api/v1/ai/forecast/ngo/{ngo_id}`, `/api/v1/ai/forecast/summary`, and `/api/v1/ai/model/metrics` with live cold-start status indicators. |
| **Context-Aware EcoBot (Hybrid LLM + Rule Fallback + Confirm Cards)** | **Implemented** | [`llm_client.py`](api/app/services/llm_client.py), [`chatbot_tools.py`](api/app/services/chatbot_tools.py), [`chatbot_actions.py`](api/app/services/chatbot_actions.py), and [`chatbot_service.py`](api/app/services/chatbot_service.py) support multi-key API rotation + backup provider failover (`LLM_API_KEYS`, `LLM_FALLBACK_*`), read-only + confirmation-gated action tools (`PENDING_CONFIRMATION` → explicit **Confirm Action** / **Cancel**), `chat_sessions`/`chat_messages`, SSE streaming (`/api/v1/chatbot/stream`), and deterministic `Rule Mode · Live Data` fallback whenever keys are absent or exhausted. |

---

## 11. Backend Installation & Local Development (`api/`)

Run the following commands in **Windows PowerShell** from the repository root:

```powershell
cd api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

1. Populate `api/.env` with your MongoDB Atlas URI, strong `JWT_SECRET_KEY`, and `CORS_ALLOWED_ORIGINS` (see [Environment Variables](#13-environment-variables)).
2. Optional — provision an Admin account (public registration rejects `ADMIN`):
   ```powershell
   .\.venv\Scripts\python.exe scripts\provision_accounts.py
   ```
3. Start the FastAPI server with auto-reload:
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
   ```

---

## 12. Frontend & Android Application (`frontend/`)

### Web Development Setup

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --port 5173
```

The Vite development server runs at `http://localhost:5173`. To preview the mobile Capacitor layout in a desktop browser during development, append `?app=mobile` (or `?app=mobile&splash=1` to inspect the opening transition).

### Android Architecture (Capacitor) & APK Build

- **Runtime Separation**: [`isNativeMobileApp()`](frontend/src/shared/utils/platform.ts) inspects `Capacitor.isNativePlatform()` so native Android launches enter [`MobileLaunchTransition.tsx`](frontend/src/mobile/components/MobileLaunchTransition.tsx), [`MobileWelcomePage.tsx`](frontend/src/mobile/pages/auth/MobileWelcomePage.tsx), [`MobileLoginPage.tsx`](frontend/src/mobile/pages/auth/MobileLoginPage.tsx), and [`MobileAppShell.tsx`](frontend/src/mobile/layouts/MobileAppShell.tsx) while browsers keep the desktop website layout.
- **Native Shell**: Configured in [`frontend/capacitor.config.ts`](frontend/capacitor.config.ts) (`appId: "com.ecoshare.ai"`, `appName: "EcoShare AI"`, `webDir: "dist"`, `CapacitorHttp.enabled: true`) with [`MainActivity.java`](frontend/android/app/src/main/java/com/ecoshare/ai/MainActivity.java) enabling Android `EdgeToEdge`, custom launcher mipmaps, `Theme.SplashScreen` drawables, and `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` / `INTERNET` permissions.

To build and verify the Android app locally (with JDK 21 and Android SDK configured):

```powershell
cd frontend
npm run cap:sync
cd android
.\gradlew.bat assembleDebug lintDebug testDebugUnitTest assembleRelease
```

- Generated debug APK: `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.
- Generated unsigned release APK (without signing credentials): `frontend/android/app/build/outputs/apk/release/app-release-unsigned.apk`.
- **Android Release Signing**: [`frontend/android/app/build.gradle`](frontend/android/app/build.gradle) supports release signing via a gitignored `frontend/android/keystore.properties` file or environment variables (`ECOSHARE_KEYSTORE_FILE`, `ECOSHARE_KEYSTORE_PASSWORD`, `ECOSHARE_KEY_ALIAS`, `ECOSHARE_KEY_PASSWORD`). Keep keystores (`.jks`/`.keystore`) and passwords strictly outside Git.
- **Official Android Distribution (`/download`)**: [`DownloadAppPage.tsx`](frontend/src/pages/DownloadAppPage.tsx) provides version info, Android 8.0+ (API 26+) minimum OS requirements, APK file size, SHA-256 checksum copy, QR code for phone handoff, and Google Play Protect / Android Advanced Protection troubleshooting guidance.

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
| `MONGODB_URI` | MongoDB Atlas SRV connection string | `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority` |
| `MONGODB_DB_NAME` | MongoDB database name | `ecoshare_ai` |
| `JWT_SECRET_KEY` | Strong random secret (min 32+ chars) | `replace_with_a_64_char_cryptographically_random_secret` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Token expiry in minutes | `60` |
| `BCRYPT_ROUNDS` | Bcrypt work factor | `12` |
| `AUTH_RATE_LIMIT_REQUESTS` / `AUTH_RATE_LIMIT_WINDOW_SECONDS` | Auth endpoint rate limit settings | `15` / `60` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `TRUSTED_PROXY_CIDRS` | Comma-separated trusted proxy CIDRs for `X-Forwarded-For` (`production`/`staging` auto-defaults to private/loopback/CGNAT hops) | *(empty)* |
| `STORAGE_BACKEND` / `STORAGE_LOCAL_DIR` | Upload storage mode (`gridfs` for persistent MongoDB GridFS, or `local`) and fallback directory | `gridfs` / `uploads` |
| `MAX_IMAGE_UPLOAD_BYTES` / `MAX_DOCUMENT_UPLOAD_BYTES` | Upload size caps | `2097152` / `5242880` |
| `LLM_ENABLED` | Enable optional OpenAI-compatible EcoBot LLM inference (`false` uses deterministic rule fallback) | `false` |
| `LLM_API_BASE_URL` | Backend-only OpenAI-compatible `/v1` base URL (OpenAI, Groq, OpenRouter, Gemini OpenAI-compat, Ollama) | `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | Primary provider secret key (never exposed to frontend bundles or APK) | *(empty unless `LLM_ENABLED=true`)* |
| `LLM_API_KEYS` | Optional comma-separated pool of additional primary keys rotated automatically on HTTP `429`/errors | *(empty)* |
| `LLM_MODEL` | Primary instruction model identifier | `llama-3.3-70b-versatile` |
| `LLM_FALLBACK_API_BASE_URL` / `LLM_FALLBACK_API_KEY` / `LLM_FALLBACK_MODEL` | Optional backup provider URL, key(s), and model used if primary keys fail or rate-limit | `https://generativelanguage.googleapis.com/v1beta/openai/` / *(empty)* / `gemini-2.5-flash` |
| `LLM_TIMEOUT_SECONDS` / `LLM_MAX_TOKENS` / `LLM_TEMPERATURE` | Clamped inference timeout (`3–60s`), max tokens (`64–1600`), temperature (`0–1`) | `18` / `550` / `0.2` |

### Frontend (`frontend/.env` — reference [`frontend/.env.example`](frontend/.env.example))

| Variable | Description | Safe Placeholder Example |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | FastAPI `/api/v1` base URL | `http://localhost:8000/api/v1` |

> **Security Reminder**: Never commit `.env` files, database credentials, API keys, or JWT secrets to Git.

---

## 14. API Documentation

When the FastAPI backend is running locally on port `8000`, interactive OpenAPI docs are available at:

- **Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`

For endpoint contracts across authentication, stakeholders, donations, requests, allocations, live GPS tracking, rule-based EcoBot, ML forecasting, and admin operations, see [`docs/api-documentation.md`](docs/api-documentation.md).

---

## 15. Testing

- **Backend Test Suite** (connects to the MongoDB Atlas URI in `api/.env`):
  ```powershell
  api\.venv\Scripts\python.exe -m pytest api/tests -v
  ```
- **Frontend ESLint**:
  ```powershell
  npm --prefix frontend run lint
  ```
- **Frontend TypeScript Check & Production Build**:
  ```powershell
  npm --prefix frontend run build
  ```

---

## 16. Deployment

EcoShare AI is configured for split cloud hosting across **Vercel**, **Render**, and **MongoDB Atlas**:

- **Frontend Website (Vercel)**: Serves the `frontend/` Vite SPA (`npm run build` → `dist/`) with SPA client-side rewrites in [`frontend/vercel.json`](frontend/vercel.json) and `VITE_API_BASE_URL` pointing to the Render backend `/api/v1` endpoint.
- **Backend API (Render)**: Runs `uvicorn app.main:app --host 0.0.0.0 --port $PORT` inside `api/` (`api/.python-version` targets Python `3.12.10`), configured with production `MONGODB_URI`, `JWT_SECRET_KEY`, and `CORS_ALLOWED_ORIGINS` (including the Vercel web origin as well as Capacitor Android origins `https://localhost`, `http://localhost`, and `capacitor://localhost` in [`config.py`](api/app/core/config.py)).
- **Android APK**: Bundles `VITE_API_BASE_URL` pointing to the live Render `/api/v1` API via `CapacitorHttp` for direct mobile connectivity.
- **Hosting Notes**: Render free-tier web services spin down after inactivity (first request after idle may take ~50s to warm up), and `STORAGE_BACKEND=local` stores uploaded files on Render's ephemeral disk unless backed by external object storage.

---

## 17. Screenshots

*Application screenshots are maintained outside Git in project review deliverables; run the local servers or Android build above to capture live views.*

| Experience | Screens Covered |
| :--- | :--- |
| **Android Mobile App** | Branded Launch Reveal (`MobileLaunchTransition`), Welcome Screen, 4-Portal Animated Sign-In (`Donor`, `NGO`, `Volunteer`, `Admin`), Role Bottom-Tab Workspaces |
| **Desktop Web Platform** | Public Landing, Split-Panel 4-Portal Animated Sign-In, Role Dashboards, Map Views, Live Delivery Tracking & Stage 8 Forecast Charts |

---

## 18. Current Project Status

### Implemented & Working
- **Foundation, Auth & RBAC**: FastAPI + Motor + MongoDB Atlas (`19` collections), JWT/bcrypt authentication, role-locked non-enumerating login portals, rate limiting, NGO verification workflow, owner/Admin RBAC on `ngo_documents`, and audit logging.
- **Food Rescue Workflow & Funnel Capture**: Full donation CRUD, atomic partial/full allocation matching, volunteer assignment & delivery lifecycle, NGO receipt confirmation, beneficiary distribution tracking, and automatic `demand_history` daily capture.
- **Maps, Route Cache, Geofencing & Stage 8 ML**: Leaflet/OpenStreetMap location picker & dashboard maps, cached server OSRM routing + Haversine fallback, `≤150m` pickup/NGO geofence arrival alerts, expiry SLA warnings, live scooter GPS tracking, and `scikit-learn` 7-day NGO demand forecasting (`/api/v1/ai/*`).
- **Context-Aware EcoBot & Action Confirmation**: Persistent MongoDB `chat_sessions`, `chat_messages`, and `agent_action_proposals`, SSE `/api/v1/chatbot/stream` & `/actions/{id}/confirm|/cancel`, multi-key + backup LLM failover (`LLM_API_KEYS`, `LLM_FALLBACK_*`), and automatic deterministic fallback.
- **Live Notification WebSockets & Code-Split Dual UX**: Authenticated `WS /api/v1/ws/notifications`, route-level `React.lazy` splitting, Framer Motion launch & 4-portal sign-in animations across web and Capacitor Android.

### Configuration & Operational Notes
- **External LLM Activation**: EcoBot runs cleanly in deterministic `Rule Mode · Live Data` out of the box and activates live OpenAI-compatible AI inference once `LLM_ENABLED=true`, `LLM_API_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` are configured in `api/.env` or Render **Environment** variables.

---

## 19. Future Enhancements

- Connect production `LLM_API_KEY` credentials on Render when ready to enable live external LLM synthesis across EcoBot sessions.
- Retrain the Stage 8 `scikit-learn` demand forecaster periodically on accumulated production `distribution_records` and `demand_history`.
- Migrate media storage from local ephemeral disk to managed object storage (e.g., S3/Cloudflare R2) for Render deployments.
- Add Firebase Cloud Messaging (FCM) native push notifications and Android background geolocation service.

---

## 20. Contribution and License

### Contributing
1. Create a feature branch from `main`.
2. Keep backend (`api/`) and frontend (`frontend/`) changes modular, typed, and verified with `pytest`, `tsc`, and `eslint`.
3. Never commit `.env` files, credentials, API keys, or local `uploads/` artifacts.
4. Open a pull request describing changes and observed test results.

### License
No license has been specified for this repository.
