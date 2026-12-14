# CoDocs dual email provider patch

Copy the backend folder into your upgraded CoDocs project. Existing frontend and database are unchanged.

## Local (SMTP default)
Keep your existing Gmail SMTP variables. If you have an API provider variable saved on Windows, set COLLAB_MAIL_PROVIDER=smtp for local development. Start with Run-Neon.ps1 if you use your existing Neon startup script. No Brevo credentials needed locally.

## Render (HTTPS API)
Create a Brevo account, verify an authorized sender address/domain and enable transactional email. Generate an API key. In Render's Environment settings add COLLAB_MAIL_PROVIDER=api, BREVO_API_KEY=<secret>, BREVO_FROM_EMAIL=<verified sender>. Set SPRING_PROFILES_ACTIVE=prod and configure the existing DB/JWT/origin variables as before. SMTP credentials are not required in API mode. Use a verified custom domain if required by the provider; sender verification alone does not guarantee delivery.

Exactly one transport is selected; no automatic retries/fallback across providers. The API response only confirms acceptance, not inbox delivery. Keep API keys server-side. Never commit secrets.

## Tests
Run mvn -pl backend clean test on your JDK 25 machine. Then test signup OTP, reset, recovery email and invitations using the selected provider. Full compilation and live delivery were not tested in the patch environment (Java 21, no Maven). No database changes are included.
