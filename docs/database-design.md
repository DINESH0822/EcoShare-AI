# EcoShare AI — MongoDB Database Design (Phase 1)

## 1. Design Strategy

EcoShare AI uses **MongoDB Atlas** with **15 purpose-built collections** rather than a single monolithic collection. Core authentication identity is stored in `users`, while role-specific attributes live in dedicated profile collections (`donor_profiles`, `ngo_profiles`, `volunteer_profiles`) linked via MongoDB `ObjectId` references (`user_id`).

All collections and indexes are initialized idempotently at application startup via `api/app/db/indexes.py`.

---

## 2. User & Role Profile Relationship Model

```
users (_id: ObjectId)
 ├── 1:1 -> donor_profiles (user_id -> users._id)      [when role == "DONOR"]
 ├── 1:1 -> ngo_profiles (user_id -> users._id)        [when role == "NGO"]
 └── 1:1 -> volunteer_profiles (user_id -> users._id)  [when role == "VOLUNTEER"]
```

### Core `users` Document Structure

| Field | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary identifier |
| `full_name` | `string` | Trimmed display name |
| `email` | `string` | Lowercased, unique index (`uq_users_email`) |
| `phone` | `string` | Contact phone number |
| `profile_image` | `object \| null` | Validated image reference (`id`, `url`, `storage_key`, `content_type`, `size_bytes`) — binary never stored in MongoDB |
| `password_hash` | `string` | bcrypt salted hash (never returned by API) |
| `role` | `string` | `DONOR` \| `NGO` \| `VOLUNTEER` \| `ADMIN` |
| `account_status` | `string` | `ACTIVE` \| `PENDING_VERIFICATION` \| `SUSPENDED` |
| `is_verified` | `bool` | Verification flag (`false` by default) |
| `created_at` | `datetime` | UTC timestamp |
| `updated_at` | `datetime` | UTC timestamp |

---

## 3. Complete 15-Collection Catalog

| # | Collection | Purpose | Key References | Key Indexes |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `users` | Core identity, bcrypt credentials, role, status | — | `email` (unique), `(role, account_status)`, `created_at` |
| 2 | `donor_profiles` | Donor business/individual type, pickup address, donation counters | `user_id -> users._id` | `user_id` (unique), `city` |
| 3 | `ngo_profiles` | NGO organization name, registration ID, capacity, admin verification workflow state | `user_id -> users._id`, `verified_by -> users._id` | `user_id` (unique), `(verification_status, city)`, `registration_number` (sparse) |
| 4 | `volunteer_profiles` | Volunteer vehicle type, city, service radius, availability state | `user_id -> users._id` | `user_id` (unique), `(availability_status, city)` |
| 5 | `donations` | Surplus food batches (quantity, storage, expiry, pickup window) | `donor_user_id -> users._id`, `donor_profile_id -> donor_profiles._id` | `(donor_user_id, status)`, `(status, expires_at)`, `created_at` |
| 6 | `donation_requests` | NGO requests/claims submitted for available donations | `donation_id -> donations._id`, `ngo_profile_id -> ngo_profiles._id` | `(donation_id, ngo_profile_id)`, `(status, created_at)` |
| 7 | `allocations` | Confirmed donor-to-NGO allocation matches (manual or AI-assisted) | `donation_id`, `request_id`, `ngo_profile_id` | `donation_id`, `(ngo_profile_id, status)` |
| 8 | `volunteer_tasks` | Pickup & delivery assignments for volunteers | `allocation_id -> allocations._id`, `volunteer_user_id -> users._id` | `allocation_id`, `(volunteer_user_id, status)` |
| 9 | `messages` | Coordination messages tied to an allocation/rescue | `allocation_id -> allocations._id`, `sender_user_id -> users._id` | `(allocation_id, created_at)`, `sender_user_id` |
| 10 | `notifications` | User alerts for matches, approvals, and task updates | `recipient_user_id -> users._id` | `(recipient_user_id, is_read, created_at)` |
| 11 | `delivery_records` | Verified pickup/drop-off timestamps, condition notes, completion proof | `task_id -> volunteer_tasks._id`, `allocation_id` | `task_id` (unique), `delivered_at` |
| 12 | `beneficiaries` | Shelters and recipient communities served by an NGO | `ngo_profile_id -> ngo_profiles._id` | `(ngo_profile_id, is_active)` |
| 13 | `distribution_records` | Final meal distribution logs to beneficiary groups | `delivery_id -> delivery_records._id`, `beneficiary_id -> beneficiaries._id` | `delivery_id`, `(beneficiary_id, distributed_at)` |
| 14 | `demand_history` | Historical regional food demand & surplus features for ML forecasting | `ngo_profile_id -> ngo_profiles._id` | `(ngo_profile_id, period_start)`, `(region, food_category)` |
| 15 | `audit_logs` | Immutable security, auth, and administrative approval audit log | `actor_user_id -> users._id` | `(actor_user_id, created_at)`, `(action, created_at)` |

---

## 4. Phase 2 Profile & NGO Verification Extensions

- **`donor_profiles`**: Extended with `donor_type` (`INDIVIDUAL`, `RESTAURANT`, `HOTEL`, `CATERING_SERVICE`, `ORGANIZATION`, `OTHER`), `state`, `pin_code`, `latitude`, and `longitude`.
- **`ngo_profiles`**: Extended with `registration_type`, `official_email`, `contact_person`, `phone_number`, `state`, `pin_code`, `latitude`, `longitude`, `description`, `areas_of_operation`, `beneficiaries_served`, `food_categories_required`, `daily_capacity_meals`, `operating_hours`, `storage_facilities`, `supporting_documents` (metadata refs only), `logo` (metadata ref), `verification_history`, and `version` (optimistic concurrency control).
- **`volunteer_profiles`**: Extended with `address`, `state`, `pin_code`, `latitude`, `longitude`, `areas_of_service`, `availability_status` (`AVAILABLE`, `BUSY`, `UNAVAILABLE`), `preferred_service_timings`, `transportation_type`, `vehicle_available`, `carrying_capacity_kg`, and `emergency_contact`.

### NGO Verification Lifecycle
1. Newly registered NGOs initialize with `users.account_status = "PENDING_VERIFICATION"`, `users.is_verified = false`, and `ngo_profiles.verification_status = "PENDING"`.
2. Admin **Approve** transitions `verification_status` to `"APPROVED"`, `account_status` to `"ACTIVE"`, `is_verified` to `true`, records `verified_by` and `verified_at`, appends `verification_history`, logs to `audit_logs`, and inserts a `notifications` record.
3. Admin **Reject** (with mandatory reason) transitions `verification_status` to `"REJECTED"`, stores `rejection_reason`, keeps `is_verified = false`, and notifies the NGO.
4. Admin **Suspend** transitions both `verification_status` and `users.account_status` to `"SUSPENDED"` and blocks login and operational endpoints.

---

## 5. Phase 3–5 Food Redistribution Collections & Lifecycles

- **`donations`**: Food surplus listings created by donors (`food_name`, `description`, `food_category`, `quantity`, `remaining_quantity`, `unit`, `estimated_kg`, `prepared_at`, `expiry_at`, `dietary_type`, `storage_requirement`, `pickup_address`, `city`, `state`, `pin_code`, `pickup_instructions`, `image_metadata`, `status`).
  - Status lifecycle: `AVAILABLE` -> `PARTIALLY_ALLOCATED` -> `ALLOCATED` -> `IN_DELIVERY` -> `COMPLETED` (or `EXPIRED` / `CANCELLED`).
- **`donation_requests`**: NGO requests against a donation (`donation_id`, `ngo_user_id`, `ngo_profile_id`, `requested_quantity`, `approved_quantity`, `urgency`, `notes`, `rule_match_score`, `rule_match_reasons`, `status`).
  - Status lifecycle: `PENDING` -> `APPROVED` / `REJECTED` / `CANCELLED`.
- **`allocations`**: Approved partial or full food allocations (`donation_id`, `request_id`, `donor_user_id`, `ngo_user_id`, `ngo_profile_id`, `allocated_quantity`, `unit`, `estimated_kg`, `status`, `assigned_volunteer_user_id`).
  - Atomic updates in `allocation_service.py` use `find_one_and_update` with `remaining_quantity >= alloc_qty` so concurrent approvals cannot oversubscribe a donation.
- **`volunteer_tasks`**: Pickup and delivery tasks linked uniquely (`uq_tasks_allocation_id`) to an allocation (`allocation_id`, `donation_id`, `donor_user_id`, `ngo_user_id`, `volunteer_user_id`, `pickup_address`, `delivery_address`, `delivery_status`, `status_history`, `pickup_notes`, `delivery_notes`).
  - Delivery status transitions (`VALID_DELIVERY_TRANSITIONS`): `PENDING_ASSIGNMENT` -> `ASSIGNED` -> `ACCEPTED` -> `PICKUP_IN_PROGRESS` -> `PICKED_UP` -> `IN_TRANSIT` -> `DELIVERED` -> `CONFIRMED_BY_NGO`.
- **`delivery_records`**: Upserted completion summaries linked by `allocation_id` / `task_id` (`confirmed_by_ngo_user_id`, `received_quantity`, `condition_notes`, `confirmed_at`).
- **`distribution_records`**: Beneficiary distribution logs submitted by approved NGOs after confirming receipt (`delivery_record_id`, `allocation_id`, `donation_id`, `ngo_user_id`, `beneficiaries_served`, `meals_served`, `distribution_location`, `notes`, `distributed_at`).
