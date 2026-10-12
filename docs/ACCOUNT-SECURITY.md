# Account security: email verification and two-step verification

## Email verification (stops fake accounts)
- **On by default now** (`REQUIRE_EMAIL_VERIFICATION=false` se band hota hai, sirf local testing ke liye).
- **Step 1, sirf asli email:** sign-up sirf `gmail.com` / `googlemail.com` se (`ALLOWED_EMAIL_DOMAINS`,
  khali = koi bhi domain par MX record zaroori). Gmail ke dots aur `+tag` hata kar ek hi address maana jata
  hai, to `a.b@gmail.com` aur `ab@gmail.com` do account nahi banate. "Address Google pe hai ya nahi" ka
  asli saboot verification link hai: inbox se link khule bina account chalu nahi hota. Verify na hua
  account dobara sign-up karke naya link pa sakta hai, to koi doosre ka email "gher" nahi sakta.
- When on: sign-up creates an unverified account and emails a link. Sign-in is refused until the
  link is opened. The link is valid 24 h; "Send the link again" is limited to once a minute.
- Existing accounts are treated as verified (migration `V5`).
- Disposable email services (mailinator, yopmail, 10minutemail...) are blocked at sign-up
  (`collab.auth.block-disposable-emails`).
- Only a SHA-256 hash of the token is stored.

### Local testing (no email account needed)
```bash
REQUIRE_EMAIL_VERIFICATION=true mvn -pl backend spring-boot:run
```
Sign up in the app, then look in the server log for:
`[mail] SMTP set nahi hai. you@x.com ke liye verification link: http://localhost:8080/app/index.html?verify=...`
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
- Sign-up aur "change password" mein password 8 se 72 bytes ka ho, aur usme **letter + number + symbol**
  teeno hon (`StrongPasswordValidator`). Frontend live checklist dikhata hai, server final faisla karta hai.
- Login par ye rule nahi lagta, to purane kamzor password wale accounts andar aa sakte hain; jab wo
  password badlenge tab naya rule lagega.

## Verification email nahi aa raha? (step 3)
Server start par log mein ek line aati hai:
- `[mail] SMTP set nahi hai ...` : `SPRING_MAIL_HOST` khali hai. Email jayega hi nahi, link sirf log mein.
  Prod profile mein verification on + SMTP khali ho to app start hi nahi hoti.
- `[mail] SMTP login theek hai` : sab sahi. Phir bhi na aaye to **Spam** folder dekho.
- `[mail] SMTP se connect/login nahi hua ...` : galat username/password. Gmail ke liye: 2-Step Verification on,
  16 letter ka App Password **bina space ke**, host `smtp.gmail.com`, port `587`, `SPRING_MAIL_USERNAME` poora
  Gmail address. Normal Gmail password kaam nahi karta.
- Sign-up par "verification email nahi ja paya" dikhe to account ban chuka hai: "Send the link again" dabao.

## Two-step verification (2FA)
- Profile (click your name, bottom of the left menu) > Security > Set up. Scan the QR with Google
  Authenticator / Authy, enter the 6-digit code, save the 8 backup codes (shown once).
- Sign-in then asks for the code. A backup code works once instead of an app code.
- TOTP is RFC 6238 (SHA-1, 30 s, 6 digits, +-1 step of clock drift), implemented in `Totp.java` and
  tested against the official RFC test vectors.
- 5 wrong codes lock code attempts for that account for 5 minutes (per server).
- Turning it off needs the password and a current code.

## Known limits
- A changed password does not sign out other devices (tokens are stateless and expire).
- There is no "forgot password" flow yet (needs the same email sending; easy to add next).
- The wrong-code lock is in memory, so with several servers each keeps its own count.
