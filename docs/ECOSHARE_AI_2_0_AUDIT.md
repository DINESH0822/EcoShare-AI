# EcoShare AI 2.0 — Stage 0 Audit Report & Upgrade Implementation Plan

> **Audit Scope & Execution Boundary**: Non-destructive code inspection, MongoDB Atlas read-only inspection, and baseline automated verification (`pytest`, ESLint, `tsc`/`vite build`, Gradle `assembleDebug`, and live Render/Vercel probes) executed on **2026-12-23**. No production database records, schemas, dependencies, or existing application workflows were altered.
>
> **Status Definitions**:
> - **VERIFIED**: Backed by inspected implementation **and** passing automated tests or direct runtime verification.
> - **PARTIAL**: Code exists, but critical capabilities, persistence, background execution, or live end-to-end device behavior are incomplete or unverified.
> - **MISSING**: No implementation exists in the active `api/` or `frontend/` stack.
> - **BLOCKED**: Cannot be verified live due to unavailable physical device/ADB attachment, Chrome DevTools debugging port, or missing third-party credentials (e.g., Firebase FCM, S3/R2, LLM API key).

---

## 1. Current Architecture

EcoShare AI is currently a modular monolith with dual web + mobile UI rendering over a single React codebase:

- **Frontend Web & Capacitor Mobile (`frontend/`)**:
  - React `19.2.6`, Vite `8.0.12`, TypeScript `~5.8.3`, Tailwind CSS `v4.3.1`, React Router `v7.18.0`, Axios `1.18.0`, Leaflet `1.9.4` + OpenStreetMap, Capacitor `9.1.1` (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`).
  - Dual layout routing via `DashboardLayout` (`frontend/src/components/layout/DashboardLayout.tsx`) and `isNativeMobileApp()`: renders `WebsiteLayout` in standard browsers (`https://eco-share-ai.vercel.app/`) and `MobileAppShell` inside Capacitor Android (`com.ecoshare.ai`).
- **Backend API (`api/`)**:
  - Python `3.12.10`, FastAPI `0.141.1`, Uvicorn `0.52.1`, Pydantic `2.13.4` / `pydantic-settings 2.14.2`, Motor `3.7.1`, PyMongo `4.20.2`, PyJWT `2.15.1`, bcrypt `5.0.0`, scikit-learn `1.10.0`, pandas `3.1.2`, numpy `2.5.5`, joblib `1.6.0`.
  - Layered layout: `app/api/v1/routes/*` -> `app/controllers/*` (auth, admin, stakeholder) & `app/services/*` -> MongoDB Atlas (`ecoshare_ai`, `16` indexed collections).
- **Live Deployments**:
  - Frontend: `https://eco-share-ai.vercel.app/` (HTTP `200`, configured with SPA fallback in `frontend/vercel.json`).
  - Backend: `https://ecoshare-ai-1.onrender.com` (HTTP `200` on `/api/v1/health` with `"database": "connected"` after Render free-tier wake-up; cold-start timed out at `20s`, succeeded within `65s`).
  - Git divergence risk: `origin/main` is at `c30942c`, whereas local repository includes uncommitted Stage 7–8, live-tracking, EcoBot, and portal-role login fixes.

---

## 2. Actual Active Directory Structure

| Directory / File | Status | Purpose Verified in Repository |
| :--- | :--- | :--- |
| `api/` | **ACTIVE** | Python FastAPI backend (`app/main.py`), ML forecasting module (`app/ml/`), tests (`tests/`), env template (`.env.example`). |
| `frontend/` | **ACTIVE** | React + Vite + TypeScript SPA (`src/App.tsx`), Android shell (`src/mobile/`), Capacitor Android native wrapper (`android/`). |
| `docs/` | **ACTIVE** | Project architecture, API, database, roadmap, and Stage 0 audit documentation. |
| `backend/` | **LEGACY / UNUSED** | Older Node.js/Express + `socket.js` + `backend/ml/` prototype. Not invoked by Vercel/Render/Capacitor configurations. Kept untouched per preservation rules. |
| `ecoshare-frontend/` | **LEGACY / REFERENCE** | Older JavaScript React + Vite prototype. Kept untouched as historical visual reference only. |
| Root scratch files (`test_*.py`, `write_css.js`) | **UNTRACKED SCRATCH** | Non-production root helper scripts left outside active packages. |

---

## 3. Existing Feature Inventory

| Capability Area | Target 2.0 Module | Current Evidence | Status |
| :--- | :--- | :--- | :--- |
| JWT Auth, bcrypt, RBAC & Portal-Role Lock | Core Security | `api/app/core/security.py`, `api/app/services/auth_service.py`, `LoginRequest.expected_role`, verified by `test_phase1_foundation.py` (`9/9` passed). | **VERIFIED** |
| Stakeholder Profiles, Multi-NGO Registration & Admin Approval | Stakeholder Governance | `stakeholder_service.py`, `ngo_service.py`, `admin_service.py`, verified by `test_phase2_stakeholders.py` (`5/5` passed). | **VERIFIED** |
| Donation CRUD, Atomic Partial/Full Allocations, Volunteer Dispatch, NGO Receipt & Distribution | Redistribution Core | `donation_service.py`, `allocation_service.py`, `delivery_service.py`, verified by `test_phase3_5_redistribution.py`. | **VERIFIED** |
| REST + WebSocket Foreground GPS Tracking & Telemetry HUD | Real-Time Logistics | `tracking_service.py`, `ws_manager.py`, `LiveTrackingPanel.tsx`, `LiveDeliveryMap.tsx`, verified by `test_phase1_tracking.py` & `test_phase2_websocket.py`. Live physical phone GPS & OSRM road route UI remain unverified on attached Android device. | **PARTIAL** |
| Background GPS Service (Android Foreground Service) | Real-Time Logistics | `AndroidManifest.xml` has `ACCESS_COARSE_LOCATION` & `ACCESS_FINE_LOCATION` only; no `@capacitor-community/background-geolocation` or Android foreground location service. | **MISSING** |
| Geofence Arrival Detection & Delayed Delivery SLA Alerts | Delivery Intelligence | No geofence radius alerts or SLA deadline scheduler exists in `delivery_service.py` or `tracking_service.py`. | **MISSING** |
| Route Calculation & Live ETA | Delivery Intelligence | Browser-side OSRM `router.project-osrm.org` fetch in `LiveDeliveryMap.tsx`; no backend route caching, fallback matrix, or persistence. | **PARTIAL** |
| EcoBot Conversational Assistant | EcoBot (Rule/Regex) | `chatbot_service.py` uses regex `_INTENT_PATTERNS` + live MongoDB queries (`test_donation_coordinates_recommendations_and_chatbot` passed). Not LLM-powered and stores zero conversation history. | **PARTIAL** |
| LLM Integration & Controlled AI Action Agent | EcoBot 2.0 Agent | No external LLM provider client, no multi-turn `chat_sessions`/`chat_messages` persistence, no tool schemas, and no confirmation-gated action execution. | **MISSING** |
| NGO Allocation Engine | Explainable Matching | `matching_service.py` (`rule_based_v1`) computes deterministic `0–100` score with explainable `reasons[]` (`distance_km`, category, storage, capacity, urgency); donor approval remains mandatory (`test_phase3_5_redistribution.py`). Not ML-trained. | **VERIFIED** (Rule-Based) |
| 7-Day NGO Demand Forecasting | AI Demand Forecasting | `api/app/ml/` (`GradientBoostingRegressor`, Test `MAE = 11.4633 kg/7d`, `RMSE = 24.2374 kg/7d` on `synthetic_dev_v1`), `/api/v1/ai/*` endpoints (`test_stage8_forecasting.py` `3/3` passed), `DemandForecastPanel.tsx` & `AdminForecastOverview.tsx`. Real DB has insufficient history (`1` distribution record across `1` day). | **PARTIAL** |
| In-App Notifications | Notifications | `stakeholder_service.py:create_notification` writes to `notifications` collection (`40` docs); frontend reads on mount (`NotificationsPanel.tsx` / `MobileAppShell.tsx`). | **VERIFIED** (DB In-App Only) |
| Real-Time Push Alerts (WebSocket Notifications / FCM) | Notifications 2.0 | No notification WebSocket channel, no `@capacitor/push-notifications`, and no `frontend/android/app/google-services.json`. | **MISSING** |
| File Upload & Media Serving | Media Storage | `storage_service.py` validates magic bytes and writes to local `api/uploads/` (`test_file_upload_magic_byte_and_size_validation` passed). Ephemeral on Render free-tier restarts; no S3/R2/Cloudinary backend implemented despite `STORAGE_BACKEND` config key. | **PARTIAL** |
| Physical Android APK Runtime & Chrome Live UI QA | Product QA | Gradle `assembleDebug` builds cleanly (`app-debug.apk`), but live ADB device (`adb devices` empty) and Chrome DevTools (`DevToolsActivePort` missing) were unavailable. | **BLOCKED** |

---

## 4. Working Features Verified by Automated Tests

The complete backend test suite (`api\.venv\Scripts\python.exe -m pytest api\tests -v`) passed **22 / 22 tests** in `131.43s` against MongoDB Atlas:

1. **Foundation & RBAC (`test_phase1_foundation.py` — 9 tests)**:
   - MongoDB Atlas connectivity and 16-collection schema creation.
   - Donor registration + bcrypt password hashing, NGO `PENDING_VERIFICATION` init, duplicate email `409`, Admin self-registration blocked `403`.
   - Login valid JWT, mismatched `expected_role` blocked `403` without issuing token, invalid credentials `401`, `/auth/me`, stateless `/auth/logout`, RBAC probes, and `15/60s` sliding-window rate limiter.
2. **Stakeholder Governance & Media Validation (`test_phase2_stakeholders.py` — 5 tests)**:
   - Role dashboard access matrix (`Donor`, `NGO`, `Volunteer`, `Admin`), profile edits & password change, magic-byte & file-size upload enforcement, multi-NGO approval/rejection/suspension, and admin user search + audit logs.
3. **Redistribution, Allocations, Recommendations & EcoBot (`test_phase3_5_redistribution.py` — 3 tests)**:
   - Donation CRUD ownership, `PENDING` NGO browsing block `403`, atomic partial allocation concurrency safety, volunteer pickup-to-delivery lifecycle, NGO receipt & beneficiary distribution, rule-based NGO recommendations (`rule_based_v1`), and EcoBot role isolation.
4. **GPS Tracking & WebSockets (`test_phase1_tracking.py`, `test_phase2_websocket.py` — 2 tests)**:
   - Unassigned volunteer rejection `403`, invalid coordinate `422`, stale location `400`, duplicate suppression, `30/min` rate limit, `200`-point bounded history retention, `tracking_stopped`, and authenticated first-message WebSocket heartbeat/location broadcasts.
5. **Stage 8 Demand Forecasting (`test_stage8_forecasting.py` — 3 tests)**:
   - Zero-leakage causal feature windows + 7-day purged chronological splits, `/api/v1/ai/model/metrics`, cold-start NGO forecast handling, invalid ObjectId `400` / missing `404`, cross-NGO privacy `403`, and Admin platform summary.

---

## 5. Partially Implemented Features

1. **Real-Time Logistics (`PARTIAL`)**:
   - Works in REST + WebSocket integration tests and React/Leaflet desktop UI; lacks background Android GPS tracking, geofence arrival detection, SLA delay alerts, route persistence, and verified physical phone GPS streaming on Android APK.
2. **EcoBot (`PARTIAL`)**:
   - Answers fixed regex intents from MongoDB (`my_donations`, `requests_status`, `deliveries_tasks`, `demand_forecast`, `live_tracking`, `verification`, `matching_logic`) but has no LLM reasoning, no stored multi-turn history, and no confirmation-gated action execution.
3. **Demand Forecasting (`PARTIAL`)**:
   - ML pipeline trains and predicts via `api/app/ml/artifacts/demand_forecaster.joblib`, but live MongoDB Atlas (`ecoshare_ai`) contains only `6` donations, `3` requests, `3` allocations, `1` distribution record across `1` day, and `0` rows in `demand_history`. Model accuracy (`MAE = 11.46 kg/7d`, `RMSE = 24.24 kg/7d`) is measured strictly on synthetic development data (`synthetic_dev_v1`), not real historical NGO activity.
4. **Notifications (`PARTIAL`)**:
   - Persists in MongoDB `notifications` (`40` docs) and loads on dashboard/sheet open, but does not push real-time notifications over WebSockets or Firebase Cloud Messaging (FCM).
5. **Media Storage (`PARTIAL`)**:
   - Local disk storage (`api/uploads/`) passes magic-byte checks, while cloud storage adapters (`S3` / `R2` / `Cloudinary`) are unimplemented.

---

## 6. Missing Features (Required for EcoShare AI 2.0)

1. **Domain Event Bus & Outbox (`event_logs` / dispatcher)** decoupling workflow mutations from WebSocket alerts, demand aggregation, SLA checks, and FCM push dispatch.
2. **Android Background Location & Foreground Service** (for uninterrupted volunteer GPS updates when screen turns off or app is backgrounded).
3. **Geofencing & Delivery Delay / SLA Alerting** (pickup arrival detection, drop-off arrival detection, stale GPS warning, overdue delivery detection).
4. **Route Calculation Caching & Reliability** (server-side OSRM proxy/cache + Haversine fallback when public OSRM rate-limits or times out).
5. **LLM-Powered EcoBot Engine** (provider abstraction, structured prompt context grounded in real MongoDB queries, conversation/session persistence, hallucination guardrails).
6. **Controlled EcoBot Action Agent** (whitelisted tool registry, role/ownership validation, two-step confirmation tokens, idempotency, immutable agent audit trail).
7. **Persistent Cloud Object Storage** (`S3` / `R2` / `Cloudinary` behind `StorageService` + migration safety for `GET /api/v1/files/*`).
8. **Firebase Cloud Messaging (FCM) Native Push Notifications** (`@capacitor/push-notifications`, `google-services.json`, device token registry in MongoDB).
9. **Continuous Real-Data `demand_history` Aggregation Pipeline** (populating `demand_history` automatically when requests, allocations, and distributions occur so real data eventually replaces `synthetic_dev_v1`).

---

## 7. Existing Bugs & Technical Risks

| Risk / Issue | Severity | Evidence & Impact |
| :--- | :--- | :--- |
| **Ephemeral Render Local Uploads** | **High** | `api/app/services/storage_service.py` stores avatars, NGO docs/logos, and food images on local container disk (`api/uploads/`), which disappears on Render free-tier restarts or redeploys. |
| **Unpushed Local Code vs Production** | **High** | Live Render & Vercel serve commit `c30942c`, lacking Stage 7 GPS fixes, Stage 8 ML forecasting, Swiggy-style tracking updates, WebSocket `jsonable_encoder` fix, EcoBot query fixes, and login `expected_role` enforcement. |
| **Render Free-Tier Cold Starts** | **Medium-High** | Observed `TimeoutError` at `20s` and recovery within `65s` on `https://ecoshare-ai-1.onrender.com/api/v1/health`. WebSockets and initial login/tracking calls suffer high initial latency after idle periods. |
| **Browser-Direct OSRM Dependency** | **Medium** | `LiveDeliveryMap.tsx` calls public `https://router.project-osrm.org` directly from client browsers; public demo server offers no SLA and may throttle or fail without backend caching/fallback. |
| **Single-Instance In-Memory State** | **Medium** | Both `auth_rate_limiter` / `tracking_rate_limiter` (`rate_limiter.py`) and `TrackingWebSocketManager._rooms` (`ws_manager.py`) live in process memory; scaling beyond 1 Uvicorn worker breaks WebSocket broadcasts and rate limiting. |
| **Frontend Main Bundle Size** | **Low-Medium** | Vite build outputs `dist/assets/index-DLMvELKD.js` (`845.95 kB`) and `food-sharing-banner` (`1,359.69 kB`) without route-level `React.lazy` code splitting. |
| **Sparse Live ML & NGO Profile Data** | **Medium** | `3/3` NGO profiles in Atlas have empty `address`, `latitude`, `longitude`, `food_categories_required`, `storage_facilities`, and `daily_capacity_meals = 0`, degrading both `rule_based_v1` matching and cold-start ML forecasts. |

---

## 8. Security & Authorization Concerns

1. **Unauthenticated File Serving Endpoint**: `GET /api/v1/files/{folder}/{filename}` (`api/app/api/v1/routes/files.py`) serves uploaded files publicly without JWT checks. While acceptable for public avatars/logos, sensitive NGO verification registration PDFs (`ngo_documents/`) should require authenticated `NGO` owner or `ADMIN` authorization (or short-lived signed URLs).
2. **Stateless JWT Without Server-Side Revocation or Refresh Flow**: `create_access_token` (`60` min) has no refresh token rotation and `/auth/logout` is client-discard only; a stolen JWT remains valid until `exp`.
3. **JWT Storage in `localStorage`**: `AuthContext.tsx` persists JWTs in `localStorage` (`ecoshare_access_token`) for SPA + Capacitor convenience; any future XSS vulnerability (such as unescaped HTML inside LLM EcoBot replies!) would expose tokens. **Strict plain-text / sanitized Markdown rendering is mandatory for Stage 4 LLM EcoBot.**
4. **LLM Prompt-Injection & Unauthorized Tool Execution Risk (Upcoming Stages 4–5)**: LLM must never generate MongoDB queries directly or execute mutations without strict Pydantic validation, RBAC re-verification against `current_user`, and explicit user confirmation.

---

## 9. Android-Specific Limitations

1. **Foreground-Only WebView GPS**: `frontend/android/app/src/main/AndroidManifest.xml` has `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION`, and `LiveTrackingPanel.tsx` uses `navigator.geolocation.watchPosition`. When the volunteer locks the phone screen or switches apps on Android, WebView suspends JS timers/geolocation -> live tracking stalls.
2. **Missing Background Location / Foreground Service**: `@capacitor-community/background-geolocation` (or a custom Capacitor Android Foreground Service plugin with persistent notification + `FOREGROUND_SERVICE_LOCATION` for Android 14+/SDK 34+) is absent.
3. **No Native Push Notifications**: `google-services.json` is absent (`Test-Path` returned `False`), `@capacitor/push-notifications` is not installed, and `build.gradle` skips `com.google.gms.google-services`.
4. **Signing & Release Packaging**: Only unsigned/debug APK (`app-debug.apk`) builds are configured (`minifyEnabled true` exists on `release`, but no keystore signing config is tracked).
5. **External Geolocation/Map Network Calls**: `CapacitorHttp` patches `fetch`/`XHR` in Capacitor (`capacitor.config.ts`), while WebSockets (`TrackingSocketClient`) rely on Android WebView native WebSocket connectivity.

---

## 10. Deployment & Persistent Storage Concerns

- **Render (`api/`)**: Ephemeral container disk wipes `api/uploads/`. Note that `api/app/ml/artifacts/` (`~151 KB` `demand_forecaster.joblib` + `model_metrics.json`) is small enough to bundle safely with Git deploys and rebuild deterministically via `forecaster.ensure_model_loaded()` if absent.
- **Vercel (`frontend/`)**: Requires `VITE_API_BASE_URL=https://ecoshare-ai-1.onrender.com/api/v1` in Vercel Production environment variables; currently `vercel.json` handles SPA rewrites cleanly.
- **MongoDB Atlas (`ecoshare_ai`)**: Connected cleanly (`16` collections indexed), currently holding test + demo records (`13` users, `6` donations, `3` requests, `3` allocations, `1` distribution).

---

## 11. Existing Tests & Baseline Results (Observed 2026-12-23)

| Check | Exact Command | Result | Details |
| :--- | :--- | :--- | :--- |
| **Python Runtime** | `api\.venv\Scripts\python.exe --version` | **PASS** | `Python 3.12.10` |
| **Backend Pytest** | `api\.venv\Scripts\python.exe -m pytest api\tests -v` | **PASS (`22/22`)** | `22 passed, 1 warning in 131.43s (0:02:11)` (`StarletteDeprecationWarning` on `httpx` TestClient). |
| **Frontend ESLint** | `npm --prefix frontend run lint` | **PASS (`0` errors)** | `0 errors, 3 warnings` (`AuthContext.tsx:146`, `native-bridge.js:36,208`), `22s`. |
| **Frontend Build** | `npm --prefix frontend run build` | **PASS** | `tsc -b && vite build` passed in `1.86s` (`2351` modules; main JS `845.95 kB`). |
| **Android APK Build** | `Set-Location frontend\android; .\gradlew.bat assembleDebug` | **PASS** | `BUILD SUCCESSFUL in 22s` (`90 actionable tasks`). |
| **MongoDB Atlas** | Read-only inspection (`inspect_stage8_data.py`) | **CONNECTED** | `16` collections; `donations=6`, `requests=3`, `allocations=3`, `distributions=1`, `demand_history=0`, `delivery_locations=0`. |
| **Live Production** | `https://eco-share-ai.vercel.app/` & `https://ecoshare-ai-1.onrender.com/api/v1/health` | **UP (Cold Start Latency)** | Vercel `200`; Render timed out at `20s` cold start, succeeded at `65s` timeout (`{"status":"healthy","database":"connected"}`). |

---

## 12. EcoShare AI 2.0 — 10-Stage Incremental Upgrade Plan

*(Modular FastAPI monolith architecture preserved — no Kafka, microservices, or DB migrations.)*

### Stage 1: Foundation and Event Architecture
- **Goal**: Establish reliable internal domain events, sync `origin/main` + Stage 7/8 baseline safely, add `demand_history` auto-capture hooks, and split frontend routes cleanly.
- **Reuse**: `api/app/main.py`, `api/app/db/collections.py`, `api/app/db/indexes.py`, `api/app/services/stakeholder_service.py` (`record_audit_event`, `create_notification`), `frontend/src/App.tsx`.
- **New Files**: `api/app/services/event_bus.py` (in-process async pub/sub + MongoDB `domain_events` outbox recorder), `api/app/models/events.py`, `api/tests/test_v2_stage1_events.py`.
- **DB Changes**: New `domain_events` collection (`event_type`, `aggregate_id`, `actor_user_id`, `payload`, `processed_at`, TTL/status indexes) and auto-upserts to existing `demand_history` on request/allocation/distribution events.
- **API Changes**: Add `GET /api/v1/admin/events` (Admin read-only event stream inspection) and `GET /api/v1/health/ready` (readiness probe warming ML + DB).
- **Frontend & Android**: Route-level `React.lazy` + `Suspense` splitting in `frontend/src/App.tsx` to bring initial JS bundle under `500 kB`.
- **Dependencies**: None (`asyncio`, `motor`, existing React 19).
- **Security**: Event payloads sanitized before storage/logging; admin-only event inspection; auth & existing endpoints untouched.
- **Automated Tests**: Event emission on donation/request/allocation/distribution, `demand_history` aggregation idempotency, failure isolation (event handler failure does not corrupt transaction).
- **Manual Acceptance**: Deploy baseline to Render/Vercel; verify cold readiness and bundle size reduction.
- **Rollback**: Feature flag `EVENT_BUS_ENABLED=true/false`; `domain_events` is append-only and optional.

### Stage 2: Reliable Real-Time GPS Tracking
- **Goal**: Upgrade foreground-only GPS into resilient foreground + Android background tracking with stale-connection heartbeats and multi-device testing.
- **Reuse**: `api/app/services/tracking_service.py`, `api/app/services/ws_manager.py`, `api/app/api/v1/routes/tracking.py`, `frontend/src/services/trackingSocket.ts`, `frontend/src/components/tracking/LiveTrackingPanel.tsx`, `frontend/android/app/src/main/AndroidManifest.xml`.
- **New Files**: `frontend/src/services/nativeLocationBridge.ts` (bridges Capacitor background location vs browser `watchPosition`), `api/tests/test_v2_stage2_tracking_resilience.py`.
- **DB Changes**: Add `tracking_heartbeat_at`, `battery_pct` (optional), and `source` (`web` | `android_fg` | `android_bg`) on `delivery_records` & `delivery_locations`; 30-day TTL index option on historical location breadcrumbs.
- **API Changes**: Extend `TrackingLocationPayload` with optional `source` & `battery_pct`; add `POST /api/v1/tracking/{allocation_id}/heartbeat`.
- **Frontend Changes**: Wake-lock / visibility recovery in `LiveTrackingPanel.tsx`, offline GPS point queue (`localStorage` ring buffer flushed on reconnect), battery-aware interval toggle.
- **Android Changes**: Integrate `@capacitor-community/background-geolocation` (or foreground location service plugin) + `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `WAKE_LOCK`, `POST_NOTIFICATIONS` (Android 13+/14+) in `AndroidManifest.xml`.
- **Dependencies**: `@capacitor-community/background-geolocation` (with graceful browser fallback).
- **Security**: Maintain strict `volunteer_user_id == current_user["_id"]` ownership and rate limiting; stop background watcher automatically on `DELIVERED`/`STOP`/`LOGOUT`.
- **Automated Tests**: Offline buffer flush order test, heartbeat staleness test, Android/browser bridge unit tests.
- **Manual Acceptance**: Lock Samsung screen for 5 minutes while volunteer moves physically; verify scooter continues gliding on Donor/NGO/Admin browsers.
- **Rollback**: Guard native bridge behind `Capacitor.isNativePlatform()` flag falling back cleanly to `navigator.geolocation`.

### Stage 3: Routing, ETA and Delivery Intelligence
- **Goal**: Replace brittle client-side OSRM calls with backend route caching, geofence arrival detection, and delayed-delivery SLA alerts.
- **Reuse**: `frontend/src/components/tracking/LiveDeliveryMap.tsx`, `api/app/services/tracking_service.py`, `api/app/services/delivery_service.py`.
- **New Files**: `api/app/services/routing_service.py` (OSRM/OpenRouteService proxy + short-TTL MongoDB/memory cache + Haversine speed fallback), `api/app/services/logistics_monitor.py` (geofence radius checks + SLA delay evaluator), `api/tests/test_v2_stage3_routing_eta.py`.
- **DB Changes**: Add `route_distance_km`, `route_eta_minutes`, `route_source` (`osrm` | `haversine_fallback`), `arrived_pickup_at`, `arrived_drop_at`, `delay_alert_sent` on `delivery_records`.
- **API Changes**: `GET /api/v1/tracking/{allocation_id}/route` returning road geometry, ETA, geofence proximity status (`AT_PICKUP`, `AT_NGO`, `EN_ROUTE`), and delay flags; `WS` event `geofence_event` & `delay_alert`.
- **Frontend & Android**: Render server-provided route + arrival banner + delayed-delivery badge inside `LiveTrackingPanel.tsx` and Admin `AdminOperationsPage.tsx`.
- **Dependencies**: `httpx` (already installed) + optional `ORS_API_KEY` env var (`OSRM` fallback).
- **Security**: Server-side rate limiting on route calls; coordinates validated & scoped strictly to authorized allocation viewers.
- **Automated Tests**: Geofence trigger at `<= 150m` from pickup/NGO, OSRM timeout fallback to Haversine ETA, SLA expiry warning before food `expires_at`.
- **Manual Acceptance**: Simulate/walk within `100m` of Pickup and NGO pins; verify automatic arrival alert and accurate fallback ETA when OSRM is blocked.
- **Rollback**: `LiveDeliveryMap.tsx` falls back cleanly to Haversine distance if backend route call fails.

### Stage 4: LLM-Powered EcoBot
- **Goal**: Upgrade EcoBot from static regex matching to contextual LLM intelligence grounded strictly in authorized live MongoDB context and stored multi-turn sessions.
- **Reuse**: `api/app/services/chatbot_service.py`, `api/app/api/v1/routes/chatbot.py`, `frontend/src/components/EcoBot.tsx`.
- **New Files**: `api/app/services/llm_client.py` (provider abstraction for Gemini / OpenAI / Anthropic via `httpx` with fallback to deterministic mode if unconfigured), `api/app/services/chat_context_service.py` (role-scoped context builder), `api/tests/test_v2_stage4_llm_ecobot.py`.
- **DB Changes**: New `chat_sessions` (`user_id`, `role`, `title`, `created_at`, `updated_at`) and `chat_messages` (`session_id`, `user_id`, `sender`, `text`, `intent`, `metadata`, `created_at`).
- **API Changes**: Upgrade `POST /api/v1/chatbot/query` (`session_id` optional) + add `GET /api/v1/chatbot/sessions`, `GET /api/v1/chatbot/sessions/{id}/messages`, `DELETE /api/v1/chatbot/sessions/{id}`.
- **Frontend & Android**: Persistent session history, clear chat, plain-text/safe-markdown rendering (NO `dangerouslySetInnerHTML`), graceful badge indicating LLM vs offline deterministic fallback.
- **Dependencies / External Services**: `LLM_PROVIDER`, `LLM_API_KEY` (secret in Render env only), `LLM_MODEL`.
- **Security**: Context fetched exclusively from authenticated `current_user["_id"]` and `role`; system prompt isolates user input against prompt injection; zero raw DB queries from LLM.
- **Automated Tests**: Cross-user session isolation (`403`), LLM outage fallback test, secret-redaction check in replies, max input/rate limit enforcement.
- **Manual Acceptance**: Ask complex multi-turn questions as Donor/NGO/Volunteer/Admin and verify accurate answers + persistence across reloads.
- **Rollback**: Automatic fallback to existing `chatbot_service.py` deterministic engine if `LLM_API_KEY` is unset or times out.

### Stage 5: Controlled EcoBot Agent & Authorized Tools
- **Goal**: Allow EcoBot to propose safe, structured workflow actions (e.g., draft donation, submit NGO request, approve request, update volunteer availability) executed ONLY after explicit user confirmation.
- **Reuse**: Existing validated services (`donation_service.py`, `allocation_service.py`, `delivery_service.py`, `stakeholder_service.py`) — never bypass business rules.
- **New Files**: `api/app/services/agent_tools.py` (strict allowlisted tool registry + Pydantic schemas), `api/app/services/agent_confirmation.py` (short-lived pending action tokens in MongoDB), `frontend/src/components/EcoBotActionCard.tsx`, `api/tests/test_v2_stage5_agent_tools.py`.
- **DB Changes**: New `agent_action_proposals` collection (`id`, `user_id`, `role`, `tool_name`, `arguments`, `status`: `PENDING_CONFIRMATION` | `EXECUTED` | `CANCELLED` | `EXPIRED`, `expires_at`, `idempotency_key`).
- **API Changes**: `POST /api/v1/chatbot/actions/{proposal_id}/confirm` & `/cancel`.
- **Frontend & Android**: Interactive confirmation card inside `EcoBot.tsx` displaying exact parameters (`food_name`, `quantity`, `ngo_name`, impact) with **Confirm** / **Cancel** buttons.
- **Dependencies**: None beyond Stage 4.
- **Security**: Server re-checks `current_user["_id"]`, role, ownership, expiry, and state transitions on confirmation; mandatory `audit_logs` entry (`AGENT_ACTION_CONFIRMED`); destructive actions (account suspension/rejection/cancellation) either disallowed or double-confirmed.
- **Automated Tests**: Unconfirmed tool never mutates DB; expired proposal rejected; cross-user confirmation returns `403`; unverified NGO tool blocked `403`; duplicate confirmation is idempotent.
- **Manual Acceptance**: Ask EcoBot as Donor to approve `25 pulao` -> click **Cancel** (no DB change) -> retry and click **Confirm** (allocation created + audited).
- **Rollback**: Toggle `ECOBOT_AGENT_ENABLED=false` disables tool proposals instantly while keeping Q&A working.

### Stage 6: Explainable NGO Allocation Engine
- **Goal**: Enhance `matching_service.py` with historical fulfillment reliability, spoilage risk, fairness/starvation balancing, and donor one-click comparison while keeping Donor approval mandatory.
- **Reuse**: `api/app/services/matching_service.py`, `frontend/src/components/MatchScoreCard.tsx`, `frontend/src/components/AIRescueInsight.tsx`, `DonorDonationDetailPage.tsx`.
- **New Files**: `api/app/services/allocation_intelligence.py` (historical acceptance/distribution reliability + Stage 8 demand priority + fairness boost), `api/tests/test_v2_stage6_explainable_matching.py`.
- **DB Changes**: Optional cached NGO reliability metrics (`fulfillment_rate`, `avg_receipt_delay_min`) computed periodically or on allocation completion.
- **API Changes**: Enrich `GET /api/v1/donations/{id}/recommended-ngos` with `factor_breakdown` (`distance`, `category`, `storage`, `capacity`, `urgency`, `demand_priority`, `reliability`) while keeping `engine: "rule_and_demand_v2"` & `is_ml_model` accurately labeled.
- **Frontend & Android**: Interactive factor breakdown bars on `MatchScoreCard.tsx` + demand-priority badge; Donor approval button remains explicit and mandatory.
- **Dependencies**: Existing Python + `forecaster.py`.
- **Security**: Expose only operational compatibility metrics to the donation owner / Admin — never other donors' private data.
- **Automated Tests**: Deterministic factor sum verification, unverified NGO exclusion, ranking changes when real demand priority or distance differs.
- **Manual Acceptance**: Inspect ranked NGO cards on a live donation and confirm every score contribution is transparently broken down.
- **Rollback**: Revert `score_ngo_match` selector flag to `rule_based_v1`.

### Stage 7: Demand Forecasting & Model Evaluation Calibration
- **Goal**: Transition forecasting from synthetic-only priors toward continuously evaluated real + synthetic hybrid retraining as real `demand_history` grows, with Admin retraining trigger & drift metrics.
- **Reuse**: `api/app/ml/dataset.py`, `api/app/ml/trainer.py`, `api/app/ml/forecaster.py`, `DemandForecastPanel.tsx`, `AdminForecastOverview.tsx`.
- **New Files**: `api/app/ml/pipeline_monitor.py` (live real-vs-predicted residual logger when weeks close), `api/tests/test_v2_stage7_retraining.py`.
- **DB Changes**: Populate `demand_history` (from Stage 1 events) + new `ml_model_runs` collection recording training dataset composition (`real_rows`, `synthetic_rows`), split dates, MAE, RMSE.
- **API Changes**: `POST /api/v1/ai/model/retrain` (Admin only, explicit data-source disclosure) + `GET /api/v1/ai/model/drift` (real error tracking once >= 14 days of live outcomes exist).
- **Frontend & Android**: Show live real-data coverage progress bar (`days collected / 14 needed for pure-real tuning`) + residual error history on `AdminForecastOverview.tsx`.
- **Dependencies**: Existing `numpy`, `pandas`, `scikit-learn`, `joblib`.
- **Security**: Admin-only retrain endpoint with concurrency lock; never claim synthetic evaluation metrics represent live real-world accuracy.
- **Automated Tests**: Retraining switches cleanly when sufficient real rows exist; refuses to overwrite better artifact if validation RMSE degrades.
- **Manual Acceptance**: Admin reviews data-coverage indicator and benchmark comparison table on web and Android.
- **Rollback**: Keep pinned baseline artifact `demand_forecaster.joblib` bundled in repo.

### Stage 8: Push Notifications & Background Processing
- **Goal**: Deliver real-time alerts via WebSockets (in-app web) and Firebase Cloud Messaging (Android native) plus background workers for expiry sweeps and SLA checks.
- **Reuse**: `stakeholder_service.py` (`create_notification`), `NotificationsPanel.tsx`, `MobileAppShell.tsx`, `frontend/android/app/build.gradle`.
- **New Files**: `api/app/services/notification_dispatcher.py` (DB + WebSocket + FCM dispatch), `api/app/services/background_jobs.py` (asyncio periodic sweep for expiring food & delivery SLA), `frontend/src/services/pushNotifications.ts`, `api/tests/test_v2_stage8_notifications.py`.
- **DB Changes**: New `device_tokens` collection (`user_id`, `platform`: `android` | `web`, `fcm_token`, `updated_at`).
- **API Changes**: `POST /api/v1/notifications/devices`, `DELETE /api/v1/notifications/devices/{token}`, `WS /api/v1/ws/notifications`.
- **Frontend & Android**: Register `@capacitor/push-notifications` on native Android login, handle notification tap deep links (e.g., `/volunteer/tasks`, `/donor/donations/{id}`), live WebSocket badge updates on web.
- **Dependencies / External Services**: `firebase-admin` (backend) + `@capacitor/push-notifications` + Firebase `google-services.json` + Render `FIREBASE_CREDENTIALS_JSON`.
- **Security**: Unregister device tokens on logout; scope notifications strictly to `recipient_user_id`.
- **Automated Tests**: Device token lifecycle, logout cleanup, notification WebSocket isolation, background expiry sweep test.
- **Manual Acceptance**: Approve NGO request from web Donor -> verify Volunteer & NGO phones receive native Android push notification even when app is closed.
- **Rollback**: Disable FCM sender via env flag; in-app MongoDB notifications remain 100% functional.

### Stage 9: Persistent Media Storage & Reliability Improvements
- **Goal**: Eliminate Render ephemeral-disk file loss by adding S3/Cloudflare R2/Cloudinary storage, authenticating sensitive document access, and preparing multi-worker readiness (Redis optional).
- **Reuse**: `api/app/services/storage_service.py`, `api/app/api/v1/routes/files.py`, `api/app/core/rate_limiter.py`.
- **New Files**: `api/app/services/cloud_storage_adapter.py` (`boto3` / `httpx` signed upload), `api/tests/test_v2_stage9_storage.py`.
- **DB Changes**: Store `storage_provider` (`s3` | `r2` | `cloudinary` | `local`), `object_key`, `is_private` on file metadata references inside `users`, `ngo_profiles`, `donations`.
- **API Changes**: Secure `GET /api/v1/files/ngo_documents/{filename}` behind owner/Admin RBAC (or short-lived signed URLs via `GET /api/v1/files/signed-url`); keep `avatars`/`food_images` safe.
- **Frontend & Android**: Reuse `resolveUploadedAssetUrl()` seamlessly for signed/CDN URLs.
- **Dependencies / External Services**: `boto3` (or `cloudinary`), cloud bucket credentials (`STORAGE_BACKEND`, `S3_BUCKET`, `S3_ENDPOINT_URL`, etc.).
- **Security**: Magic-byte verification preserved; private NGO verification PDFs never publicly enumerable; signed URLs expire quickly (`<= 15 min`).
- **Automated Tests**: Cloud adapter mock/integration tests, unauthorized NGO doc access `403`, path traversal protection.
- **Manual Acceptance**: Upload donation photo & NGO PDF, restart Render backend, verify media loads cleanly after restart.
- **Rollback**: Switch `STORAGE_BACKEND=local` immediately if cloud bucket fails.

### Stage 10: End-to-End Security, Performance & Product QA
- **Goal**: Full release hardening, Android signed APK generation, load/concurrency verification, and live end-to-end QA across Web & Android devices.
- **Reuse**: Complete `api/tests/` and `frontend/` build + Capacitor pipeline.
- **New Files**: `frontend/tests/` (Playwright E2E tests for web), `api/tests/test_v2_e2e_security.py`, release signing checklist in `docs/RELEASE_CHECKLIST.md`.
- **DB Changes**: Review query explain plans & compound indexes across all collections.
- **API Changes**: Security headers middleware (`X-Content-Type-Options`, `Referrer-Policy`), optional Redis rate-limiter / WebSocket Pub/Sub adapter for multi-worker scale, refresh token rotation & `revoked_tokens` if required.
- **Frontend & Android**: Signed release APK / AAB config (keystore kept strictly outside Git), Lighthouse performance & accessibility audit, physical Samsung device regression checklist.
- **Automated Tests**: Full pytest suite + Playwright browser E2E + ESLint + `tsc -b && vite build` + Gradle release lint/build.
- **Manual Acceptance**: Complete 4-role end-to-end rescue run on live Vercel + Render + physical Android device (`Donation -> Match -> Request -> Approve -> Background GPS -> Geofence Arrival -> Delivery -> Receipt -> Distribution -> Demand Update`).
- **Rollback**: Tagged Git release rollback (`vercel rollback`, Render deploy rollback).

---

## 13. Decisions & External Credentials Required Before Implementation

1. **Git Sync Timing**: Confirm when to commit and push current local Stage 7–8 + EcoBot + Auth fixes to `origin/main` so Stage 1 starts from a clean synced repository.
2. **Stage 4 LLM Provider**: Choose provider (`Google Gemini`, `OpenAI`, or `Anthropic`) and provide `LLM_API_KEY` + preferred model in Render `api/.env` (never committed).
3. **Stage 8 Push Notifications**: Provide Firebase project `google-services.json` (Android app) and Firebase Admin service-account credentials (`FIREBASE_CREDENTIALS_JSON`) for FCM.
4. **Stage 9 Persistent Object Storage**: Choose provider (`Cloudflare R2`, `AWS S3`, or `Cloudinary`) and provide bucket/API credentials so uploads survive Render restarts.
5. **Stage 2–3 Routing & Android Devices**: Confirm whether `OSRM` proxy + Haversine fallback is sufficient or provide an `OpenRouteService` / `Mapbox` API key, and confirm availability of a physical Android phone + USB/Wireless ADB for Stage 2 background GPS validation.
