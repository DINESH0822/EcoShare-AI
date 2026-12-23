# EcoShare AI — Development Roadmap

## Phase 1: Foundation & Project Setup (Completed)
- Separate React + Vite + TypeScript + Tailwind CSS frontend (`frontend/`) and Python + FastAPI + Motor backend (`api/`).
- MongoDB Atlas connectivity and 15-collection indexed schema initialization.
- Real authentication: bcrypt password hashing, HS256 JWT tokens, `/api/v1/auth/*` endpoints, rate limiting, and RBAC dependencies.

## Phase 2: Stakeholder Management & Role-Based Dashboards (Completed)
- Dedicated light eco-green role-protected dashboards, profiles, and settings for **Donor**, **NGO**, **Volunteer**, and **Admin**.
- Multi-NGO independent registration and **Admin NGO Verification System** (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`) with mandatory rejection reasons and audit logs.
- Magic-byte validated file upload storage (`profile_image`, NGO `logo`, NGO `supporting_documents`, donation `food_images`) stored outside MongoDB.

## Phases 3–5: Food Redistribution, Allocation, Delivery Tracking & Rule-Based Matching (Current — Completed)
- **Donation Management (`donations`)**: Donor CRUD, food image uploads, expiry tracking, and `AVAILABLE -> REQUESTED -> PARTIALLY_ALLOCATED / ALLOCATED -> PICKUP_SCHEDULED -> PICKED_UP -> IN_TRANSIT -> DELIVERED -> COMPLETED` lifecycle.
- **Approved NGO Requests & Atomic Allocations (`donation_requests`, `allocations`)**: Approved-NGO browsing/filtering, duplicate pending request prevention, Donor approval/rejection, and atomic conditional decrement preventing over-allocation.
- **Volunteer Dispatch & Delivery Tracking (`volunteer_tasks`, `delivery_records`, `distribution_records`)**: Available task acceptance, Donor/Admin volunteer assignment, strict state-machine delivery updates, NGO receipt confirmation, and beneficiary distribution logs.
- **Rule-Based Matching (`matching_service.py`)**: Transparent `rule_based_v1` scoring (distance/city, food category, storage, capacity, expiry urgency, request urgency) with explainable reason strings (not a trained ML model).
- **Persistent Notifications & Admin Monitoring**: Event-driven MongoDB `notifications` and read-only Admin operational monitoring (`/admin/operations`).

## Stage 6–7: Maps, Live GPS Tracking, EcoBot & Capacitor Android App (Completed)
- **Maps & GPS (`LocationPicker`, `DashboardMap`)**: Leaflet + OpenStreetMap interactive location picking across Donor, NGO, Volunteer profiles and donation creation, plus real-DB network maps.
- **Live GPS & WebSocket Delivery Tracking (`/api/v1/tracking/*`, `/api/v1/ws/tracking/*`)**: Real device GPS tracking with bounded `delivery_locations` retention (200 points/delivery), WebSocket live broadcasts, animated scooter marker with heading orientation, breadcrumb trail, leg-aware OSRM road routing, and live throughput (`kg/hr`).
- **EcoBot Assistant (`/api/v1/chatbot/query`)**: Role-aware conversational assistant on web and Android.
- **Capacitor Android App (`frontend/android/`)**: Dedicated `MobileAppShell`, bottom navigation, hardware back-button handling, launcher icon & splash screen, `ACCESS_COARSE_LOCATION`/`ACCESS_FINE_LOCATION` permissions, and debug APK build.

## Stage 8: Real AI/ML Food Demand Forecasting (Completed)
- **ML Pipeline (`api/app/ml/`)**: `dataset.py`, `trainer.py`, and `forecaster.py` generating `27` leak-free features across 7 food categories, comparing `HistoricalAverageBaseline`, `RandomForestRegressor`, and `GradientBoostingRegressor` with chronological 7-day-purged validation/test splits (`GradientBoostingRegressor` selected: Test `MAE = 11.4633 kg/7d`, `RMSE = 24.2374 kg/7d`).
- **API & UI**: `/api/v1/ai/forecast/ngo/{ngo_id}`, `/api/v1/ai/forecast/summary`, and `/api/v1/ai/model/metrics` wired to `DemandForecastPanel` (`NGODashboardPage`) and `AdminForecastOverview` (`AdminDashboardPage`) on both website and Android.

## Future Enhancements (Post-Project MVP)
- Retrain Stage 8 forecasting weights on live `distribution_records` / `demand_history` once multi-week production activity accumulates.
- Add Redis-backed distributed rate limiting, S3/Cloudinary persistent media storage, automated SMS/email alerts, and signed Play Store release builds.
