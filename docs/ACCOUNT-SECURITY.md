# Account security (strict email verification + recovery)

See [AUTH-FIX.md](AUTH-FIX.md) for the updated flow, commands and testing checklist. Email verification is mandatory; the app no longer prints tokens in logs or supports a verification-off flag. V15 requires existing users to re-verify. Password and TOTP rules remain as implemented in StrongPasswordValidator.java and Totp.java. Forgotten email ID is not password reset; verified secondary mailbox setup is required first.
