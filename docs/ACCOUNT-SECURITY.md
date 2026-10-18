# Account security: email verification and two-step verification

## Email verification (stops fake accounts)
- **On by default now** (turned off via `REQUIRE_EMAIL_VERIFICATION=false`, for local testing only).
- **Step 1, real email only:** sign-up only from `gmail.com` / `googlemail.com` (`ALLOWED_EMAIL_DOMAINS`, empty = any domain but an MX record is required). Removing Gmail dots and `+tag` treats them as one address, so `a.b@gmail.com` and `ab@gmail.com` do not create two accounts. The real proof that "this address is on Google" is the verification link: without opening the link from the inbox, the account is not activated. An unverified account can sign up again to get a new link, so no one else can "capture" someone's email.
- When on: sign-up creates an unverified account and emails a link. Sign-in is refused until the link is opened. The link is valid 24 h; "Send the link again" is limited to once a minute.
- Existing accounts are treated as verified (migration `V5`).
- Disposable email services (mailinator, yopmail, 10minutemail...) are blocked at sign-up (`collab.auth.block-disposable-emails`).
- Only a SHA-256 hash of the token is stored.

### Local testing (no email account needed)
```bash
REQUIRE_EMAIL_VERIFICATION=true mvn -pl backend spring-boot:run
```
Sign up in the app, then look in the server log for:
`[mail] SMTP not set. Verification link for you@x.com: http://localhost:8080/app/index.html?verify=...`
Open that link in the browser.

### Real emails (Gmail example)
Google account, 2-Step Verification on, then create an "App password". Start the server with:
```bash
export SPRING_MAIL_HOST=smtp.gmail.com SPRING_MAIL_PORT=587
export SPRING_MAIL_USERNAME=you@gmail.com SPRING_MAIL_PASSWORD=<app password>
export SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH=true SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE=true
export APP_BASE_URL=http://localhost:8080   # your public address when deployed
export REQUIRE_EMAIL_VERIFICATION=true
mvn -pl backend spring-boot:run
```
Gmail limits sends per day. For a public site use Brevo or Resend SMTP with the same variables.

## Passwords (step 2)
- In sign-up and "change password", the password must be 8 to 72 bytes and contain **letter + number + symbol** all three (`StrongPasswordValidator`). The frontend shows a live checklist; the server makes the final decision.
- This rule does not apply at login, so accounts with old weak passwords can still sign in; when they change their password, the new rule applies.

## Verification email not arriving? (step 3)
One line appears in the server log at startup:
- `[mail] SMTP not set ...` : `SPRING_MAIL_HOST` is empty. Email will not be sent; the link only appears in the log. In the prod profile, if verification is on and SMTP is empty, the app will not start.
- `[mail] SMTP login OK` : all good. If it still doesn't arrive, check the **Spam** folder.
- `[mail] SMTP connect/login failed ...` : wrong username/password. For Gmail: turn on 2-Step Verification, use a 16-character App Password **without spaces**, host `smtp.gmail.com`, port `587`, `SPRING_MAIL_USERNAME` is the full Gmail address. A normal Gmail password does not work.
- If sign-up shows "verification email could not be sent", the account was created: click "Send the link again".

## Two-step verification (2FA)
- Profile (click your name, bottom of the left menu) > Security > Set up. Scan the QR with Google Authenticator / Authy, enter the 6-digit code, save the 8 backup codes (shown once).
- Sign-in then asks for the code. A backup code works once instead of an app code.
- TOTP is RFC 6238 (SHA-1, 30 s, 6 digits, +-1 step of clock drift), implemented in `Totp.java` and tested against the official RFC test vectors.
- 5 wrong codes lock code attempts for that account for 5 minutes (per server).
- Turning it off needs the password and a current code.

## Known limits
- A changed password does not sign out other devices (tokens are stateless and expire).
- There is no "forgot password" flow yet (needs the same email sending; easy to add next).
- The wrong-code lock is in memory, so with several servers each keeps its own count.
