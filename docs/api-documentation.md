# EcoShare AI — API Documentation (v1)

Base URL (Local): `http://localhost:8000/api/v1`  
Interactive Swagger UI: `http://localhost:8000/docs`  
ReDoc: `http://localhost:8000/redoc`

---

## Error Format

All errors return a consistent JSON structure without leaking stack traces or internal secrets:

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or expired access token"
  }
}
```

---

## Endpoints

### 1. Health Check
`GET /api/v1/health`

Checks FastAPI readiness and performs a live `ping` against MongoDB Atlas.

- **Auth**: Public
- **200 OK**:
```json
{
  "status": "healthy",
  "service": "EcoShare AI API",
  "version": "1.0.0",
  "environment": "development",
  "database": "connected",
  "timestamp": "2026-12-01T12:00:00Z"
}
```
- **503 Service Unavailable**: Returned with `"status": "degraded"` and `"database": "disconnected"` if MongoDB Atlas is unreachable.

---

### 2. Register User
`POST /api/v1/auth/register`

Creates a new `users` document (with bcrypt-hashed password) and an associated role profile document (`donor_profiles`, `ngo_profiles`, or `volunteer_profiles`).

- **Auth**: Public (rate-limited: 15 requests / 60s per IP)
- **Allowed Roles**: `DONOR`, `NGO`, `VOLUNTEER` (`ADMIN` self-registration is explicitly rejected with `403 Forbidden`)
- **Request Body**:
```json
{
  "full_name": "Ananya Rao",
  "email": "ananya@example.com",
  "phone": "+91 9876543210",
  "password": "StrongPassword123",
  "role": "NGO",
  "organization_name": "Hope Food Relief Trust",
  "registration_number": "NGO-KA-2026-001",
  "city": "Bengaluru",
  "address": "Indiranagar"
}
```
- **Responses**:
  - `201 Created`: Returns `access_token`, `token_type: "bearer"`, `expires_in`, and sanitized `user` + `profile`.
  - `403 Forbidden`: Attempted self-registration with `role: "ADMIN"`.
  - `409 Conflict`: Email address is already registered.
  - `422 Unprocessable Content`: Validation failure (weak password, invalid email, missing NGO `organization_name`).
  - `429 Too Many Requests`: Rate limit exceeded.

---

### 3. Login
`POST /api/v1/auth/login`

Authenticates credentials against stored bcrypt hashes and returns a signed HS256 JWT access token.

- **Auth**: Public (rate-limited: 15 requests / 60s per IP)
- **Request Body**:
```json
{
  "email": "ananya@example.com",
  "password": "StrongPassword123"
}
```
- **Responses**:
  - `200 OK`: Returns `access_token`, `token_type`, `expires_in`, and sanitized `user` + `profile`.
  - `401 Unauthorized`: Invalid email or password.
  - `403 Forbidden`: Account is `SUSPENDED`.
  - `429 Too Many Requests`: Rate limit exceeded.

---

### 4. Current Authenticated User
`GET /api/v1/auth/me`

Returns the authenticated user's profile from MongoDB without `password_hash`.

- **Auth**: `Authorization: Bearer <access_token>`
- **Responses**:
  - `200 OK`: Returns `UserPublicResponse`.
  - `401 Unauthorized`: Missing, malformed, expired, or invalid JWT.

---

### 5. Logout
`POST /api/v1/auth/logout`

Acknowledges stateless JWT logout.

- **Auth**: `Authorization: Bearer <access_token>`
- **Strategy**: Phase 1 uses short-lived signed JWT bearer tokens without server-side session state (`stateless_jwt_client_discard`). The frontend discards the stored token upon calling this endpoint. Server-side token blocklists/revocation can be added in Phase 2+ without changing this endpoint contract.
- **200 OK**:
```json
{
  "message": "Logged out successfully. Discard the access token on the client.",
  "strategy": "stateless_jwt_client_discard"
}
```

---

### 6. Phase 1 RBAC Verification Probes
Used to verify role-based access control dependencies (`require_roles(...)`):

- `GET /api/v1/auth/rbac/admin-check` — Requires `ADMIN` role (`403` for all non-admin users).
- `GET /api/v1/auth/rbac/ngo-check` — Requires `NGO` role (`403` for non-NGO users).

---

## Phase 2 Stakeholder, Upload & Admin Endpoints

### Users & Notifications
- `GET /api/v1/users/me` — Fetch authenticated user and linked role profile.
- `PATCH /api/v1/users/me` — Update `full_name` and `phone`.
- `PATCH /api/v1/users/me/password` — Change password after verifying `current_password`.
- `POST /api/v1/users/me/profile-image` — Multipart upload (magic-byte validated JPEG/PNG/WebP, max 2 MB).
- `GET /api/v1/notifications` — List notifications & unread count for the authenticated user.
- `PATCH /api/v1/notifications/{notification_id}/read` — Mark owned notification as read.
- `GET /api/v1/files/{folder}/{filename}` — Safely serve uploaded local media/documents.

### Donor (`role == DONOR`)
- `GET /api/v1/donors/dashboard` — Real MongoDB donation counts (0 until Phase 3), profile completion, recent activity.
- `GET /api/v1/donors/profile` — Fetch donor user + `donor_profiles` document.
- `PUT /api/v1/donors/profile` — Update donor type, organization name, contact info, address, and coordinates.

### NGO (`role == NGO`)
- `GET /api/v1/ngos/dashboard` — Verification status, real DB counts, profile completion, recent activity.
- `GET /api/v1/ngos/profile` — Fetch NGO user + `ngo_profiles` document.
- `PUT /api/v1/ngos/profile` — Update NGO details, operational capacity, food categories, hours, and storage (cannot modify `verification_status`).
- `GET /api/v1/ngos/verification-status` — Current status (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`), rejection reason, and verification history.
- `POST /api/v1/ngos/documents` — Upload supporting document (PDF/JPEG/PNG/WebP, max 5 MB).
- `DELETE /api/v1/ngos/documents/{doc_id}` — Remove supporting document.
- `POST /api/v1/ngos/logo` — Upload NGO logo image.
- `GET /api/v1/ngos/operational-access` — Protected by `require_approved_ngo`; blocks `PENDING`, `REJECTED`, and `SUSPENDED` NGOs with `403`.

### Volunteer (`role == VOLUNTEER`)
- `GET /api/v1/volunteers/dashboard` — Task counters (0 until Phase 3), availability status, profile completion, recent activity.
- `GET /api/v1/volunteers/profile` — Fetch volunteer user + `volunteer_profiles` document.
- `PUT /api/v1/volunteers/profile` — Update areas of service, availability, timings, vehicle details, capacity, and emergency contact.

### Admin (`role == ADMIN`)
- `GET /api/v1/admin/dashboard` — Live MongoDB aggregations (users by role, NGO verification counts, suspended accounts, recent registrations, audit logs).
- `GET /api/v1/admin/users` — Paginated, searchable (`search`), filterable (`role`, `account_status`) users list.
- `GET /api/v1/admin/users/{user_id}` — Detailed user view with linked role profile and audit history.
- `PATCH /api/v1/admin/users/{user_id}/status` — Activate or suspend user (prevents self-suspension and suspending the last active `ADMIN`).
- `GET /api/v1/admin/ngos` — Paginated, searchable, filterable (`verification_status`, `city`) NGO list.
- `GET /api/v1/admin/ngos/pending` — Pending NGO verification queue.
- `GET /api/v1/admin/ngos/{ngo_id}` — Full NGO profile, documents, and account details.
- `PATCH /api/v1/admin/ngos/{ngo_id}/verification` — `APPROVE`, `REJECT` (mandatory `reason`), or `SUSPEND` with optimistic concurrency, `audit_logs`, and `notifications`.
- `GET /api/v1/admin/donations`, `GET /api/v1/admin/requests`, `GET /api/v1/admin/allocations`, `GET /api/v1/admin/deliveries` — Paginated operational monitoring.

---

## Phases 3–5 Food Redistribution & Delivery Endpoints

### Donations (`/api/v1/donations`)
- `POST /api/v1/donations` (`DONOR`) — Create food donation listing.
- `GET /api/v1/donations/my` (`DONOR`) — List donor's own donations (paginated, status filter).
- `GET /api/v1/donations/available` (`NGO`, approved only) — Browse non-expired available donations with search, category, city, dietary filters, and `rule_based_v1` match preview.
- `GET /api/v1/donations/{donation_id}` (`DONOR` owner / `NGO` approved / `VOLUNTEER` / `ADMIN`) — Donation details (+ rule-based recommended NGOs for owner).
- `PATCH /api/v1/donations/{donation_id}` (`DONOR` owner) — Edit eligible (`AVAILABLE` / `REQUESTED`) donation.
- `POST /api/v1/donations/{donation_id}/cancel` (`DONOR` owner) — Cancel eligible donation and decline pending requests.
- `POST /api/v1/donations/{donation_id}/images` (`DONOR` owner) — Upload validated food photo.
- `GET /api/v1/donations/{donation_id}/requests` (`DONOR` owner) — List incoming NGO requests with NGO details and match score.
- `POST /api/v1/donations/{donation_id}/requests` (`NGO`, approved only) — Submit food request (duplicate pending requests blocked with `409`).

### Requests & Allocations (`/api/v1/requests`, `/api/v1/allocations`)
- `GET /api/v1/requests/my` (`NGO`, approved only) — List NGO's submitted requests.
- `POST /api/v1/requests/{request_id}/cancel` (`NGO`, approved only) — Cancel pending request.
- `POST /api/v1/requests/{request_id}/approve` (`DONOR` owner) — Atomically allocate full or partial quantity (`PARTIALLY_ALLOCATED` / `ALLOCATED`).
- `POST /api/v1/requests/{request_id}/reject` (`DONOR` owner) — Decline request with optional reason.
- `GET /api/v1/allocations/my` (`DONOR`) — List donor allocations & delivery records.
- `GET /api/v1/allocations/volunteers/available` (`DONOR` / `ADMIN`) — List active volunteers.
- `POST /api/v1/allocations/{allocation_id}/assign-volunteer` (`DONOR` owner / `ADMIN`) — Assign volunteer (`ASSIGNED`).

### Volunteer & NGO Delivery Lifecycle (`/api/v1/volunteers`, `/api/v1/ngos`)
- `GET /api/v1/volunteers/tasks/available` (`VOLUNTEER`) — List unassigned `ASSIGNMENT_PENDING` tasks.
- `POST /api/v1/volunteers/tasks/{allocation_id}/accept` (`VOLUNTEER`) — Atomically accept an open task (`ACCEPTED`).
- `GET /api/v1/volunteers/tasks/my` (`VOLUNTEER`) — List volunteer's assigned tasks & history.
- `PATCH /api/v1/volunteers/tasks/{task_id}/status` (`VOLUNTEER` assignee) — Validated transitions (`ACCEPTED -> PICKUP_IN_PROGRESS -> PICKED_UP -> IN_TRANSIT -> DELIVERED`, or `FAILED` / `CANCELLED` with mandatory reason).
- `GET /api/v1/ngos/deliveries` (`NGO`, approved only) — List incoming deliveries and distribution records.
- `POST /api/v1/ngos/deliveries/{allocation_id}/confirm-receipt` (`NGO`, approved only) — Confirm `DELIVERED -> RECEIVED`, log received/damaged quantities & discrepancy notes.
- `POST /api/v1/ngos/deliveries/{allocation_id}/distribute` (`NGO`, approved only) — Record beneficiary distribution (`RECEIVED -> DISTRIBUTED`, marks parent donation `COMPLETED` when fulfilled).

---

## Stage 6–8 Real-Time Tracking, Chatbot & AI Demand Forecasting Endpoints

### Live GPS Delivery Tracking (`/api/v1/tracking`, `/api/v1/ws/tracking`)
- `POST /api/v1/tracking/{allocation_id}/start` (`VOLUNTEER` assignee) — Start live tracking session.
- `POST /api/v1/tracking/{allocation_id}/location` (`VOLUNTEER` assignee) — Submit rate-limited GPS coordinates (`latitude`, `longitude`, `accuracy_m`, `heading`, `speed_mps`, `recorded_at`), store up to 200 recent points in `delivery_locations`, and broadcast via WebSocket.
- `POST /api/v1/tracking/{allocation_id}/stop` (`VOLUNTEER` assignee / `ADMIN`) — Stop tracking session and broadcast `tracking_stopped`.
- `GET /api/v1/tracking/{allocation_id}` (Authorized `DONOR` / `NGO` / `VOLUNTEER` / `ADMIN`) — Enriched tracking snapshot including `pickup_coords`, `destination_coords`, payload metrics, `gps_pings_count`, and `latest_location`.
- `GET /api/v1/tracking/{allocation_id}/history` — Retrieve recent GPS breadcrumb trail points.
- `WS /api/v1/ws/tracking/{allocation_id}` — Real-time WebSocket stream (JWT authenticated via first `{ "type": "auth", "token": "..." }` message frame).

### EcoBot & Recommendations
- `GET /api/v1/donations/{donation_id}/recommended-ngos` (`DONOR` owner / `ADMIN`) — Rule-based ranked NGO recommendations (`rule_based_v1`).
- `POST /api/v1/chatbot/query` (Authenticated) — Role-aware EcoBot query handler.

### AI Demand Forecasting (`/api/v1/ai`)
- `GET /api/v1/ai/forecast/ngo/{ngo_id}` (`NGO` own org / `ADMIN`) — 7-day daily + category food demand forecast (`GradientBoostingRegressor`), 14-day history comparison, priority score, and cold-start data availability status.
- `GET /api/v1/ai/forecast/summary` (`ADMIN` platform-wide / `NGO` own org only) — NGO allocation priority ranking and platform category demand totals.
- `GET /api/v1/ai/model/metrics` (Authenticated) — Chronological split details, `MAE`/`RMSE` benchmarks (`HistoricalAverageBaseline` vs `RandomForestRegressor` vs `GradientBoostingRegressor`), feature list, and synthetic training disclosure.
