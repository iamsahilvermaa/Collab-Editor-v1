# CoDocs authentication update (Hinglish)

## Kya badla?
- Fake but valid-looking Gmail address ka existence format, domain, MX ya SMTP acceptance se guarantee nahi hota. Signup pending database row bana sakta hai; JWT, REST aur WebSocket access tab tak nahi milte jab tak mailbox owner activation complete na kare.
- Verification mandatory hai; environment flag se disable nahi hoti. SMTP credentials missing hon to signup fails; token kabhi logs mein nahi print hota.
- Activation link se password choose karo, phir login. Ye pre-registration attacker ke password ko replace karta hai; link click alone login nahi karta, TOTP remain karta hai. Verification token SHA-256 hashed, 24h default expiry, atomic one-time consumption. Resend 60s default cooldown. Old JWTs without new proof-version claim rejected.
- Forgot email ID: Profile > Recovery mein different permanent secondary email set karo; current password aur (if enabled) 2FA code do. Mailbox se random one-time confirmation code paste karo (15 min). Login > Forgot email ID > verified secondary email. Generic reply; actual registered address secondary inbox mein, no password/JWT. Reminder cooldown 5 min per account; maximum 10 matches per request. No recovery address set = no automatic lookup. Forgot password is separate and not added.
- Existing accounts: V15 migration intentionally resets email_verified for ALL old users, not documents/IDs/password hashes/TOTP. Backup first; old users must request verification link and choose password again. Accounts whose inbox is inaccessible cannot activate without administrative recovery. Restart every app server (avoid mixing old and new versions). Do not delete DB volume.
- SMTP password was embedded in the input ZIP. Revoke it, create a fresh app password, do not commit .env or share it. Historical java_diff.txt (old source dump) and outdated compiled frontend assets omitted. Backend configuration now reads environment variables.

## Windows PowerShell: project root

```powershell
# 1. Infrastructure (existing persistent database/Redis volumes retained)
docker compose up -d

# 2. Frontend build into backend static/app (required before integrated run)
cd frontend
npm ci
npm run build
cd ..

# 3. Backend environment (fill your own values; never paste credentials into chat/Git)
$env:SPRING_MAIL_HOST = 'smtp.gmail.com'
$env:SPRING_MAIL_PORT = '587'
$env:SPRING_MAIL_USERNAME = 'YOUR_SENDER@gmail.com'
$env:SPRING_MAIL_PASSWORD = 'YOUR_NEW_APP_PASSWORD_WITHOUT_SPACES'
$env:APP_BASE_URL = 'http://localhost:8080'
$env:APP_JWT_SECRET = 'REPLACE_WITH_A_RANDOM_SECRET_AT_LEAST_32_BYTES'
# JDK 25 + Maven required
mvn -pl backend -am test
mvn -pl backend spring-boot:run
```
Open `http://localhost:8080/app/index.html`. For frontend hot reload in a second terminal: `cd frontend; npm run dev`. Set APP_BASE_URL to `http://localhost:5173` before starting backend for Vite link testing; Vite base is /app/ (open `http://localhost:5173/app/`).

Production: set APP_BASE_URL to your actual HTTPS frontend origin (no trailing /app), APP_WS_ALLOWED_ORIGINS, APP_JWT_SECRET, SPRING_MAIL_HOST, SPRING_MAIL_PORT, SPRING_MAIL_USERNAME, SPRING_MAIL_PASSWORD and database settings in hosting environment or untracked .env for Compose. Use `docker compose -f docker-compose.prod.yml up -d --build` only if using the supplied two-backend/nginx deployment; do not run both local DB and production DB setups accidentally. Gmail sender account must have 2-step enabled and an app password available; if SMTP blocked by hosting provider use a supported SMTP relay. Check startup mail connection log, spam folder and correct APP_BASE_URL.

## Exact files
Backend base: `backend/src/main/java/com/collab/`
- `auth/AuthService.java`: signup, login, verify token, resend, startRecoveryEmail, confirmRecoveryEmail, forgotEmail.
- `auth/MailService.java`: real SMTP, activation code/link and recovery reminder.
- `auth/AuthController.java`: public verification/forgot endpoints and protected recovery setup.
- `auth/dto/AccountDtos.java`, `UserResponse.java`: input constraints and recovery metadata.
- `auth/JwtService.java`, `JwtAuthFilter.java`, `config/SecurityConfig.java`, `ws/ExistingAuthGateway.java`: old-token invalidation and verified-account enforcement.
- `user/User.java`, `UserRepository.java`: recovery columns and atomic updates.
- `backend/src/main/resources/db/migration/V15__strict_email_and_recovery.sql`: Flyway migration.
- `frontend/src/components/Login.jsx`, `ProfileModal.jsx`, `frontend/src/App.jsx`, `frontend/src/api.js`: UI and API calls.

## Acceptance tests (run locally with real test mailboxes)
1. Invalid domain and malformed address: rejected. Random valid-looking Gmail: no usable account/JWT, cannot sign in; SMTP may accept before later bounce.
2. SMTP missing/wrong: no activation; no verification token in server logs. Retry after SMTP corrected and cooldown elapsed.
3. Real signup: no JWT in response; click link, choose password, verify, login. Repeat old link: invalid. Expired link: invalid. Resend: previous token invalid.
4. Direct API + WebSocket using pre-update or unverified token: rejected. For 2FA-enabled verified account, login still requires valid code.
5. Recovery settings: wrong password/code rejected; same email rejected; wrong/expired/reused confirmation rejected; valid code stores secondary email. Previously verified secondary stays active until replacement verified.
6. Forgot email: verified recovery address receives account ID reminder. Unknown/unverified secondary: same HTTP 204; no email. Rapid repeat: cooldown suppresses mail. No password/login token returned.
7. Existing account after migration: requires re-verification, old documents remain after login.
8. Run Maven and frontend tests (`cd frontend; npm test; npm run build`) and confirm Flyway V15 applied.

## Limitations / release notes
The updated source needs a fresh frontend build. This environment lacks JDK 25 and Maven; full Spring/Postgres/Flyway/SMTP and browser integration testing must be done on your machine. Public SMTP endpoints still need edge-wide anti-abuse rate limits/CAPTCHA for production (per-account DB cooldown already present); synchronous mail timing is not a guarantee against enumeration. Pending signup rows may require periodic cleanup; never delete existing documents when doing so. Gmail is default allowed domain, configurable via ALLOWED_EMAIL_DOMAINS. This is not a guarantee of detecting every fake email before SMTP delivery.
