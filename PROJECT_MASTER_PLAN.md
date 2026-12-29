# EcoShare AI — Project Master Plan & Single Source of Truth

**Last Updated:** 2026-12-29  
**Repository Baseline:** `main` at `ddf7687` (`origin/main`) with verified local stabilization changes & locally signed `VERIFIED_RELEASE` APK (`9.3 MB`, `B35E0BCE...`) pending user approval to commit/deploy  
**Repository Root:** `c:\Users\Dinesh\OneDrive\Desktop\EcoShare-AI`  
**Production Endpoints Inspected:**
- Website (Vercel): `https://eco-share-ai.vercel.app/` (`HTTP 200` on `/download` & `HEAD /downloads/EcoShare-AI.apk`, `Content-Length: 16191621` pre-deploy baseline)
- Backend API (Render): `https://ecoshare-ai-1.onrender.com/` (`HTTP 200` on `/api/v1/health/ready` after cold start: `database="connected"`, `ml_model_ready=true`, `llm_configured=false`)

---

## 1. Status System Legend

| Status | Definition |
| :--- | :--- |
| **PASS** | Directly verified working via executed tests, builds, or live probes |
| **FIXED** | Confirmed bug or security issue fixed in local code and verified by passing regression tests/builds (awaiting deploy if targeting live Render/Vercel) |
| **FAIL** | Confirmed defect not yet fixed |
| **BLOCKED** | Requires external third-party credentials, developer account, or physical device access not available in this session |
| **NOT TESTED** | Pending physical Android handset / interactive browser / post-deploy live smoke check |

---

## 2. Current System Architecture

```mermaid
flowchart LR
    WEB["Vercel SPA (frontend/src + WebsiteLayout + vercel.json headers)"] -->|"HTTPS + JWT + WSS"| API["FastAPI Monolith (api/app/main.py on Render)"]
    APK["Capacitor Android App (com.ecoshare.ai + MobileAppShell)"] -->|"CapacitorHttp + HTTPS/WSS"| API
    API --> AUTH["JWT + Token Revocation + Trusted-Proxy Rate Limiter + RBAC"]
    AUTH --> CORE["Core Services: Auth, Stakeholder, Donation, Allocation, Delivery, Admin"]
    AUTH --> LOG["Tracking & Routing: tracking_service.py, routing_service.py (OSRM + Haversine)"]
    AUTH --> BOT["EcoBot & Agent: chatbot_service.py, chatbot_tools.py, chatbot_actions.py"]
    AUTH --> ML["Stage 8 Forecaster: GradientBoostingRegressor (api/app/ml/)"]
    AUTH --> STORE["StorageService: Durable MongoDB GridFS + Local Fallback + /files/* Headers"]
    CORE --> DB[("MongoDB Atlas: ecoshare_ai (20 collections + GridFS uploads bucket)")]
    LOG --> DB
    BOT --> DB
    STORE --> DB
    LLM["OpenAI-Compatible LLM API"] -.->|"Optional when LLM_ENABLED=true"| BOT
```

### Active vs Legacy Directories & Clean Root Hygiene
- `api/` (**ACTIVE**): Python 3.12 FastAPI backend, MongoDB Atlas Motor repositories, `GradientBoostingRegressor` ML module (`synthetic_dev_v1`), and `pytest` suite (`39` tests across `9` test modules).
- `frontend/` (**ACTIVE**): React `19.2.6` + Vite `8.0.12` + TypeScript `~5.8.3` + Tailwind CSS `4.3.1` + Framer Motion + Leaflet + Capacitor `9.1.1` Android project (`frontend/android/`).
- `docs/` (**ACTIVE**): Architecture (`architecture.md`), API reference (`api-documentation.md`), database design (`database-design.md`), presentation, and historical stage references.
- Legacy `backend/` & `ecoshare-frontend/`: Removed from workspace/Git in commit `3ecfa4b` (stale editor tabs pointing to deleted paths should simply be closed).
- Root documentation consolidated into `PROJECT_MASTER_PLAN.md` and `README.md`.

---

## 3. Complete Issue Audit, Fixes & Current Status

### 3.1 Security & Authentication
| ID | Issue / Capability | Root Cause / Resolution Summary | Status |
| :--- | :--- | :--- | :---: |
| **SEC-01** | Volunteer Donation Detail IDOR (`VOL-02`) | Scoped `GET /api/v1/donations/{id}` in `donations.py` & `donation_service.py`: `DONOR` = owner only; `VOLUNTEER` = assigned allocation/task only (`403` otherwise); `NGO` = `ACTIVE` + normalized `APPROVED` + open or linked donation only; `ADMIN` = full access. Verified in `test_donation_detail_idor_enforces_ownership_and_assignment`. | **FIXED** *(awaits deploy)* |
| **SEC-02** | WebSocket Auth & Close Handling (`NOTIF-02`) | Added `validate_ws_handshake` (checks `Origin` & `Authorization` pre-`accept()`), `_bound_ws_reason` (`<= 120` UTF-8 bytes per RFC 6455), `safe_ws_close`, role-claim verification, and snapshot-gated `TrackingSocketClient`/`NotificationSocketClient` (`1008` halt, 10s auth timeout, 3-retry cap). Verified in `test_websocket_auth_close_handling_and_edge_cases` & live frontend build. | **FIXED** *(live Render verify awaits deploy)* |
| **SEC-03** | Auth Rate-Limit `X-Forwarded-For` Spoofing (`AUTH-05`) | Replaced untrusted leftmost XFF read with `extract_client_ip` (`TRUSTED_PROXY_CIDRS`, right-to-left hop stripping, malformed/length clamping, IPv6 normalization, `10_000` bucket cap). Verified in `test_extract_client_ip_ignores_untrusted_xff_and_parses_trusted_right_to_left` & `test_auth_rate_limit_cannot_be_bypassed_by_xff_spoofing`. | **FIXED** *(awaits deploy)* |
| **SEC-04** | JWT Non-Revocation on Logout & Password Change (`AUTH-06`) | Added `jti` + `token_version` (`tv`) to JWT claims, added MongoDB TTL `revoked_tokens` collection (`expireAfterSeconds=0`), revoked active tokens on `POST /api/v1/auth/logout` (`strategy: "server_jwt_revocation"`), and incremented `token_version` on `change_user_password`. Verified across HTTP + WebSocket in `test_jwt_revocation_on_logout_and_password_change`. | **FIXED** *(awaits deploy)* |
| **SEC-05** | Production `/docs` Exposure & Missing Security Headers (`ADM-02`, `AND-04`) | `main.py` disables `/docs`, `/redoc`, `/api/v1/openapi.json` when `APP_ENV == "production"` (`unless DEBUG=true`) and adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`. Added matching headers in `frontend/vercel.json`, `files.py` (`CSP: default-src 'none'; sandbox`), and `frontend/public/robots.txt`. | **FIXED** *(awaits deploy)* |
| **SEC-06** | Password Recovery Flow (`AUTH-07`) | No unauthenticated password-recovery endpoint exists because no transactional email provider (`SMTP` / `RESEND`) is configured in `.env` or Render. Cannot fabricate email delivery. | **BLOCKED** |
| **SEC-07** | Public Admin Self-Reg Block, Non-Enumerating Login & Protected `ngo_documents` (`AUTH-01..04`) | Verified via live Render probes and `pytest` (`403` admin reg, `401` across protected endpoints, owner/Admin-only `ngo_documents`). | **PASS** |

### 3.2 Backend Core, EcoBot, ML & Storage
| ID | Issue / Capability | Root Cause / Resolution Summary | Status |
| :--- | :--- | :--- | :---: |
| **BOT-01** | EcoBot Fallback Request-Approval Key Mismatch (`BOT-03`) | Fixed `chatbot_service.py` to read `pending[0].get("request_id") or pending[0].get("id")`. Verified end-to-end (proposal -> confirm -> `APPROVED`) in `test_ecobot_fallback_approve_request_and_tracking_error_handling`. | **FIXED** *(awaits deploy)* |
| **BOT-02** | EcoBot `AppException.detail` `AttributeError` (`BOT-04`) | Updated `chatbot_tools.py` exception handlers to read `getattr(exc, "message", None)` before `detail`. Verified in `test_ecobot_fallback_approve_request_and_tracking_error_handling`. | **FIXED** *(awaits deploy)* |
| **BOT-03** | Live Render External LLM Key Configuration (`BOT-02`) | Live Render `/health/ready` reports `"llm_configured": false` because no LLM API keys are set in Render env vars. Deterministic `Rule Mode · Live Data` remains truthful and active. | **BLOCKED** |
| **STO-01** | Ephemeral Container Uploads on Render (`DON-02`) | Added durable MongoDB GridFS backend (`AsyncIOMotorGridFSBucket`, `uploads` bucket) in `storage_service.py` (`STORAGE_BACKEND=gridfs` default, automatic `production`/`staging` upgrade from `local`, local disk read fallback, async/sync cleanup). Verified in `test_gridfs_durable_storage_and_security_headers`. | **FIXED** *(awaits deploy)* |
| **DB-01** | `COLLECTION_REGISTRY` Schema Drift | Synced `collections.py` (`20` collections incl. `delivery_locations`, `chat_sessions`, `chat_messages`, `agent_action_proposals`, `revoked_tokens`) and updated `test_phase1_foundation.py` assertion (`20`). | **FIXED** |
| **ML-01** | Stage 8 Food Demand Forecasting (`ADM-04`) | `GradientBoostingRegressor` (`synthetic_dev_v1`) passes `3/3` tests in `test_stage8_forecasting.py` and `/health/ready` reports `ml_model_ready: true`. Accrual of live multi-week `demand_history` continues organically. | **PASS** *(dev synthetic dataset disclosure)* |

### 3.3 Android, Gradle & Distribution
| ID | Issue / Capability | Root Cause / Resolution Summary | Status |
| :--- | :--- | :--- | :---: |
| **AND-01** | Gradle `:app:lintReportDebug` Crash (`GRAD-01`) | `frontend/android/app/build.gradle` enabled `minifyEnabled true` at line 27 without `shrinkResources true`, crashing `SarifReporter.computeContext` (`Index 24 out of bounds for length 19` against 18-line `capacitor.build.gradle`). Enabling `shrinkResources true` fixed `:app:lintReportDebug` cleanly (`0` lint errors). | **FIXED** |
| **AND-02** | `AndroidManifest.xml` Element Order (`GRAD-02`) | Moved `<uses-permission>` and `<uses-feature>` elements before `<application>`, clearing the `ManifestOrder` warning. | **FIXED** |
| **AND-03** | VS Code `Gradle: Build Error` & `MainActivity.java` Problem 1 (`GRAD-03`) | Monorepo root `.vscode/settings.json` lacked nested Gradle settings and `frontend/android/local.properties` (`sdk.dir`) was missing. Added gitignored `local.properties` and configured `.vscode/settings.json` (`gradle.nestedProjects: ["frontend/android"]`, JDK 21 home, `java.jdt.ls.androidSupport.enabled: "on"`). *(Note: run `Gradle: Refresh All` / `Java: Clean Java Language Server Workspace` in VS Code if Eclipse JDT caches the old error.)* | **FIXED** |
| **AND-04** | Permanent Release Keystore & `VERIFIED_RELEASE` APK (`AND-06`, `DIST-01`) | Permanent release keystore verified outside repo at `D:\EcoShare-Secrets\ecoshare-release.jks` (`2,796` bytes); gitignored `frontend/android/keystore.properties` (`hasStorePassword=true`, `hasKeyPassword=true`) binds alias `ecoshare_release` to `signingConfigs.release`. Built `app-release.apk` cleanly (`assembleRelease -PrequireReleaseSigning=true`), verified via `apksigner` (APK Signature Scheme v2, RSA-2048, cert `SHA-256: 0b8b2a2dca8485a5435319b514bbebe4ccfe304323737b70079a2496bd502111`) and `aapt2` (`com.ecoshare.ai`, `versionCode=1`, `versionName=1.0`, `minSdkVersion=26`, `targetSdkVersion=37`, `debuggable=false`), and completed local replacement of `frontend/public/downloads/EcoShare-AI.apk` (`9,776,344` bytes / `9.3 MB`, `SHA-256: B35E0BCE7C8B7E09DCF70BE4623755FF5379124EAA0CA5019D8B50AC49100ABC`, `apkMetadata.generated.json` status **`VERIFIED_RELEASE`**). Physical-device installation test (`AND-07`) and remote Vercel deployment remain pending approval. | **FIXED** *(VERIFIED_RELEASE local APK ready; device test & deploy pending)* |
| **AND-05** | Download Page Metadata, Canonical URL, QR Code & Release UI (`AND-09`) | `frontend/scripts/sync-apk-metadata.mjs` (`apk:metadata` / `--verify-release`) extracts binary metadata and sets `VERIFIED_RELEASE` on `EcoShare-AI.apk`. Locked `DownloadAppPage.tsx` QR code & Copy Share Link strictly to `https://eco-share-ai.vercel.app/download` (zero `localhost`/`127.0.0.1`), updated button (`Download Release APK`), `ShieldCheck` security icon, emerald badge styling, and removed stale QA/debug labels when `VERIFIED_RELEASE` is active. | **FIXED** *(awaits deploy)* |
| **AND-06** | Google Play Protect & Android Advanced Protection (`DIST-03`) | Verified against official Google documentation: Play Protect scans/warns on direct browser `.apk` sideloads (`More details -> Install anyway` if verified), and **Android Advanced Protection intentionally blocks web APK sideloading** outside Google Play, ADB, or OEM app stores. Documented truthfully on `/download`; universal install without sideload friction requires publishing on **Google Play Console**. | **BLOCKED** |
| **AND-07** | Physical Redmi/Android Sideload, Background GPS & FCM Push | `adb devices -l` (sandbox) returned no attached handset; no Firebase `google-services.json` or background geolocation service exists (browser/WebView GPS pauses when screen locks). | **NOT TESTED** / **BLOCKED** |

### 3.4 Frontend Web & Mobile UX
| ID | Issue / Capability | Root Cause / Resolution Summary | Status |
| :--- | :--- | :--- | :---: |
| **FE-01** | Admin Operations Filter, Search & Pagination (`ADM-03`) | Added status filter dropdowns (per tab enum), search bar, and Prev/Next pagination controls (`limit=12`) to `AdminOperationsPage.tsx`. | **FIXED** *(awaits deploy)* |
| **FE-02** | Mobile Phone Validation & Stale Phase Text (`AUTH-08`, `NGO-02`) | Added `phone.trim().length < 7` check to `MobileRegisterPage.tsx` and updated stale Phase 2/3 text in `Footer.tsx`, `NGOVerificationPage.tsx`, and `HowItWorksPage.tsx`. | **FIXED** *(awaits deploy)* |
| **FE-03** | Live Browser Interactive & Mobile Viewport DOM Walkthrough | Chrome `DevToolsActivePort` (`AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) is missing on workstation (`ENOENT`) and live QA writes are held back on production Atlas; responsive Tailwind grids (`grid-cols-12`, `md:grid-cols-3`, `flex-wrap`, `break-all`) verified in source/build. | **BLOCKED** |

---

## 4. Latest Executed Verification Results (Post-Final-Edit)

All checks below ran cleanly after the final code/configuration edits:

| Domain | Exact Command Executed | Result | Scope & Duration |
| :--- | :--- | :---: | :--- |
| **Backend Complete Suite** | `Set-Location api ; .\.venv\Scripts\python.exe -m pytest tests/ -v` | **PASS (`39/39`)** | `39 passed, 0 failed, 1 Starlette deprecation warning in 320.94s (0:05:20)` across all 9 test modules against live MongoDB Atlas (`test_chatbot_llm`: 4, `test_phase1_foundation`: 9, `test_phase1_security_fixes`: 9, `test_phase1_tracking`: 1, `test_phase2_stakeholders`: 5, `test_phase2_websocket`: 1, `test_phase3_5_redistribution`: 3, `test_stage8_forecasting`: 3, `test_v2_ecoshare_complete`: 4). |
| **Frontend Lint & Build** | `npm --prefix frontend run lint ; npm --prefix frontend run build` | **PASS** | `eslint .` exited `0` (`0` errors); `apk:metadata` synced `EcoShare-AI.apk` (`1.0 code=1, minSdk=26, status=VERIFIED_RELEASE, 9.3 MB`); `tsc -b && vite build` compiled `2834` modules cleanly. Built `DownloadAppPage`/`appLinks` bundles show `"Download Release APK"` and zero `localhost` / `127.0.0.1` / `location.origin` or QA labels. |
| **Download QR Decode Verification** | `QRCode.toDataURL` (`220x220`) decoded via `pngjs` + `jsqr` | **PASS** | Decoded payload verified exact match: `https://eco-share-ai.vercel.app/download`. |
| **Live Production Download Baseline** | `GET /download`, `HEAD /downloads/EcoShare-AI.apk` *(prior to deploy)* | **PASS** *(pre-deploy remote baseline)* | Remote `/download` = `200`; remote `/downloads/EcoShare-AI.apk` still serves committed `ddf7687` (`16,191,621` bytes) until deployment is approved. |
| **Mobile Download Viewport DOM Check** | Chrome DevTools (`browser` subagent `6463647e-80a6-4613-9be2-b27e3bb03994`) | **BLOCKED** | Blocked because `DevToolsActivePort` is unavailable on Chrome (`ENOENT`). |
| **Capacitor Sync** | `npm --prefix frontend run cap:sync` | **PASS** | Removed `dist/downloads`, synced updated `dist/` bundle + `capacitor.config.json` + `@capacitor/app@9.0.2` (non-fatal global AppData telemetry write `EPERM` ignored). |
| **Signing Ignore, Metadata Gate & Keystore Protection** | `git check-ignore -v ...`, `git status --short --ignored`, `sync-apk-metadata.mjs --verify-release` | **PASS** | Confirmed `frontend/android/keystore.properties` (`hasStorePassword=true`, `hasKeyPassword=true`) and `D:\EcoShare-Secrets\ecoshare-release.jks` (`2,796` bytes) are protected/untracked; `--verify-release` passed (`VERIFIED_RELEASE`, `debuggable=false`, non-debug cert). |
| **Permanent Release APK Build & Non-Gradle Verification (`VERIFIED_RELEASE`)** | `.\gradlew.bat clean assembleRelease -PrequireReleaseSigning=true` + `apksigner` + `aapt2` + `Get-FileHash` on `frontend/public/downloads/EcoShare-AI.apk` | **PASS** | Signed release APK built (`6m 10s`), replaced local `EcoShare-AI.apk` cleanly (`9,776,344` bytes / `9.3 MB`, `SHA-256: B35E0BCE7C8B7E09DCF70BE4623755FF5379124EAA0CA5019D8B50AC49100ABC`); `apksigner verify` v2 = `true` (`CN=dinesh`, `certSha256: 0b8b2a2dca8485a5435319b514bbebe4ccfe304323737b70079a2496bd502111`, RSA-2048); `aapt2` confirmed `package='com.ecoshare.ai' versionCode='1' versionName='1.0' minSdkVersion:'26' targetSdkVersion:'37'`, `application-debuggable` absent; ZIP check verified `ecoshare-ai-1.onrender.com/api/v1` present (`449` entries, no `downloads/` or `localhost`). |
| **Android Clean Debug Build, Lint & Unit Tests** *(prior Gradle verification)* | `Set-Location frontend\android ; .\gradlew.bat clean assembleDebug lintDebug testDebugUnitTest --console=plain` | **PASS** | `BUILD SUCCESSFUL in 1m 32s` (`140` tasks, `0` lint errors). |

---

## 5. Android Release Signing & Safe Deployment Guide

### Creating & Using a Permanent Release Keystore (Outside Git)
1. Create a secure directory **outside the Git repository** (never inside `EcoShare-AI`) and generate an RSA 2048-bit permanent release keystore interactively so passwords never appear in command arguments, terminals, or AI logs:
   ```powershell
   New-Item -ItemType Directory -Force D:\EcoShare-Secrets | Out-Null
   keytool -genkeypair -v -keystore D:\EcoShare-Secrets\ecoshare-release.jks -alias ecoshare_release -keyalg RSA -keysize 2048 -validity 10000
   ```
   *(Enter a strong store password, organization details, and confirm cleanly at the interactive prompt.)*
2. Configure gitignored `frontend/android/keystore.properties` (never committed; alternatively export `ECOSHARE_KEYSTORE_FILE`, `ECOSHARE_KEYSTORE_PASSWORD`, `ECOSHARE_KEY_ALIAS`, and `ECOSHARE_KEY_PASSWORD` in your user/CI environment):
   ```properties
   storeFile=D:\\EcoShare-Secrets\\ecoshare-release.jks
   storePassword=<YOUR_STORE_PASSWORD>
   keyAlias=ecoshare_release
   keyPassword=<YOUR_KEY_PASSWORD>
   ```
3. Sync web assets, build the signed release APK (with `-PrequireReleaseSigning=true` to guarantee failure if signing is misconfigured), verify signature + manifest + checksum, swap the hosted APK only after verification succeeds, and run strict metadata sync:
   ```powershell
   cd frontend
   npm run cap:sync
   cd android
   .\gradlew.bat clean assembleRelease -PrequireReleaseSigning=true --console=plain
   & "D:\EcoShare-Android-SDK\build-tools\36.0.0\apksigner.bat" verify --verbose --print-certs app\build\outputs\apk\release\app-release.apk
   & "D:\EcoShare-Android-SDK\build-tools\36.0.0\aapt2.exe" dump badging app\build\outputs\apk\release\app-release.apk
   Get-FileHash app\build\outputs\apk\release\app-release.apk -Algorithm SHA256
   # Only after all checks pass:
   Copy-Item app\build\outputs\apk\release\app-release.apk ..\..\public\downloads\EcoShare-AI.apk -Force
   cd ..\..
   node frontend\scripts\sync-apk-metadata.mjs --verify-release
   ```
4. Back up `D:\EcoShare-Secrets\ecoshare-release.jks` offline in two safe locations (loss of the signing key permanently prevents publishing in-place updates for installed users and Google Play App Signing upgrades without key reset).

### Debug-to-Release Upgrade Implications for Existing Users
- **Signature Mismatch Rejection**: Android enforces identical signing certificates across in-place updates (`same applicationId: com.ecoshare.ai`). Because existing testers installed the debug-signed QA APK (`CN=Android Debug, O=Android, C=US`), installing the permanent release-signed APK directly over it fails with **`App not installed`** (over ADB: `INSTALL_FAILED_UPDATE_INCOMPATIBLE`).
- **Required Migration Step for QA Testers**: Existing devices running the QA debug APK must **uninstall EcoShare AI cleanly once** (or `adb uninstall com.ecoshare.ai`) before installing the permanent release APK. No cloud user data is lost because accounts, donations, NGO requests, and tracking records live on FastAPI + MongoDB Atlas (local saved tokens simply require signing back in once).
- **Version Bump Discipline**: For every subsequent release-signed APK update after replacing the debug build, increment `versionCode` (e.g., `2`, `3`, ...) and `versionName` in `frontend/android/app/build.gradle` so Android treats future permanent-key builds as valid upgrades.

### Deployment Checklist (Vercel & Render)
- **Render (`api/`)**: Root directory `api`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Ensure `APP_ENV=production`, `DEBUG=false`, `STORAGE_BACKEND=gridfs`, valid `MONGODB_URI`, strong `JWT_SECRET_KEY`, `CORS_ALLOWED_ORIGINS` (`https://eco-share-ai.vercel.app`), and single worker (`--workers 1`) for in-memory WebSocket rooms/rate-limiters. Optionally add `LLM_ENABLED=true` + LLM keys.
- **Vercel (`frontend/`)**: Root directory `frontend`, set `VITE_API_BASE_URL=https://ecoshare-ai-1.onrender.com/api/v1` in Production env vars; `frontend/vercel.json` handles SPA rewrites, security headers, and `.apk` MIME headers.

---

## 6. Pending User Decisions & Next Actions

1. **Physical Handset Testing (Pending):** Connect an Android device via USB debugging (`adb devices`) to install `frontend/public/downloads/EcoShare-AI.apk` (after uninstalling any prior debug-signed QA build once) and verify login, image upload, WebSocket notifications, GPS delivery tracking, and `/download` flows end-to-end.
2. **Git Synchronization & Production Deployment Approval (Pending):** Confirm when to commit verified local changes (including `frontend/public/downloads/EcoShare-AI.apk`, `apkMetadata.generated.json`, `DownloadAppPage.tsx`, backend security fixes, and `PROJECT_MASTER_PLAN.md`) to `main`, push to `origin/main`, and trigger Vercel & Render deployments.
3. **Keystore Offline Backup:** Keep two offline backups of `D:\EcoShare-Secrets\ecoshare-release.jks` alongside `frontend/android/keystore.properties` (never committed).
4. **Optional Future Credentials:** Supply Render LLM API keys (`BOT-03`), SMTP email credentials (`SEC-06`), or Firebase `google-services.json` (`AND-07`) + Google Play Console account (`AND-06`) whenever ready.
