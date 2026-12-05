# EcoShare AI — Phase 2 Implementation Guide

## 1. Stakeholder Responsibilities & Dashboards

| Role | Frontend Routes | Responsibilities & Features |
| :--- | :--- | :--- |
| **Donor** | `/donor/dashboard`, `/donor/profile`, `/donor/settings` | View donation summary metrics (0 until Phase 3), profile completion, recent activity; edit donor type, organization name, contact info, address, coordinates; upload profile image; change password. |
| **NGO** | `/ngo/dashboard`, `/ngo/profile`, `/ngo/verification`, `/ngo/settings` | Support multiple independent NGOs; manage organization profile, capacity, food requirements, operating hours, storage facilities; upload logo & supporting registration documents; view verification status, rejection reason, and verification timeline. |
| **Volunteer** | `/volunteer/dashboard`, `/volunteer/profile`, `/volunteer/settings` | Track task counters (0 until Phase 3) and availability status; manage service areas, preferred timings, transport mode, vehicle availability, carrying capacity, service radius, and emergency contact. |
| **Admin** | `/admin/dashboard`, `/admin/users`, `/admin/ngos`, `/admin/ngos/pending`, `/admin/settings` | View live MongoDB stakeholder & NGO verification statistics; search/filter/inspect users; activate/suspend accounts (with last-active-admin protection); inspect NGO profiles & documents; approve, reject (mandatory reason), or suspend NGOs. |

---

## 2. NGO Verification Workflow & Authorization Rules

- **Allowed Verification States**: `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`.
- **Onboarding**: Every newly registered NGO starts in `ngo_profiles.verification_status = "PENDING"` and `users.account_status = "PENDING_VERIFICATION"`.
- **Self-Approval Prevention**:
  - `PUT /api/v1/ngos/profile` uses a strict schema (`NGOProfileUpdateRequest`) that excludes verification fields.
  - `PATCH /api/v1/admin/ngos/{ngo_id}/verification` is mounted under `/admin` protected by `require_roles(UserRole.ADMIN)`.
- **Operational Gating**:
  - `require_approved_ngo` (`api/app/api/dependencies.py`) enforces `users.account_status == "ACTIVE"` and `ngo_profiles.verification_status == "APPROVED"`.
  - Rejected (`REJECTED`) NGOs receive `403 Forbidden` on `/api/v1/ngos/operational-access` while retaining access to `/ngo/profile` and `/ngo/verification` to view the rejection reason and update documents.
  - Suspended (`SUSPENDED`) NGOs and users are blocked at both login and JWT dependency verification (`403 Forbidden`).
- **Concurrency & Audit Trail**:
  - Verification updates use `find_one_and_update` with `version` optimistic concurrency checks, push entries into `verification_history`, log `NGO_VERIFICATION_UPDATED` in `audit_logs`, and persist a user alert in `notifications`.

---

## 3. Database Extensions

- Preserved all 15 Phase 1 MongoDB collections (`users`, `donor_profiles`, `ngo_profiles`, `volunteer_profiles`, `notifications`, `audit_logs`, plus Phase 3–4 domain collections).
- Added Phase 2 profile fields and `ngo_profiles.organization_name` index (`idx_ngo_profiles_org_name`).
- Enforced one profile per user via unique `user_id` indexes on `donor_profiles`, `ngo_profiles`, and `volunteer_profiles`.
- Every profile update strictly binds to `current_user["_id"]` from the validated JWT so users can never view or modify another user's profile.

---

## 4. File Upload Strategy

- Implemented in `api/app/services/storage_service.py`.
- **No Binary Storage in MongoDB**: Uploaded files are written to local storage (`STORAGE_LOCAL_DIR=uploads`, configurable for persistent disk or future S3-compatible object storage), and only metadata (`id`, `storage_backend`, `storage_key`, `url`, `content_type`, `size_bytes`, `original_name`, `uploaded_at`) is stored in MongoDB.
- **Content-Based Security Validation**:
  - Client-supplied filenames and MIME headers are ignored for validation.
  - Leading file bytes are inspected via `_sniff_magic_bytes` (JPEG `\xff\xd8\xff`, PNG `\x89PNG\r\n\x1a\n`, WebP `RIFF....WEBP`, PDF `%PDF-`).
  - Enforces size limits (`2 MB` for images, `5 MB` for NGO documents) and generates UUID filenames with safe extensions.

---

## 5. Verification & Test Results

- **Backend Automated Tests (`pytest`)**: `14 passed in 60.19s` across `api/tests/test_phase1_foundation.py` (9 tests) and `api/tests/test_phase2_stakeholders.py` (5 comprehensive multi-assertion tests covering RBAC matrix, profile updates/ownership/validation, password change, magic-byte & size upload validation, multi-NGO verification workflow, and Admin aggregations/search/suspension/audit logs).
- **Frontend Build & Lint**: `npm run build` (`tsc -b && vite build`) succeeded in `1.79s`; `npm run lint` exited `0` (0 errors, 1 pre-existing Fast Refresh warning on `AuthContext.tsx`).
- **UI Restoration & Portal Routes**: Restored the light eco-green sustainability palette (`#f6fbf8` background, `#ffffff` elevated cards, `#112a1f` forest headings, `emerald-700` accents) across all public, auth, Donor, NGO, Volunteer, and Admin pages, and added role-specific portal routes (`/donor/login`, `/ngo/login`, `/volunteer/login`, `/admin/login`, `/donor/register`, `/ngo/register`, `/volunteer/register`) with an interactive portal switcher and password visibility toggle.
- **Live End-to-End Verification**: Uvicorn + Vite dev proxy live HTTP verification (`verify_phase2_e2e.py`) passed across Donor registration, dashboard, profile update, and NGO verification status against MongoDB Atlas.

---

## 6. Known Limitations

- Local disk upload storage (`STORAGE_BACKEND=local`) requires a persistent volume or S3-compatible object storage adapter for ephemeral container hosts.
- Notification delivery is database-backed pull (`GET /api/v1/notifications`); real-time WebSocket push and automated email/SMS dispatch are deferred to Phase 3.
- Frontend route protection relies on React Router guards backed by backend FastAPI authorization; automated browser UI tests (Playwright/Cypress) are not configured in this repository yet (frontend verification relied on TypeScript compilation, ESLint, Vite build, and live HTTP E2E proxy checks).
