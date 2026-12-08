# Admin Bootstrap (One-Time, Secure)

This project has **no public admin registration/bootstrap endpoint**. Public registration only allows `CUSTOMER` and `FREELANCER`.

Use this one-time CLI to create the **first** ADMIN account safely.

## Safety behavior
- Reads admin values from environment variables (no hardcoded credentials).
- Never prints passwords, tokens, or database URLs.
- Checks for an existing `ADMIN` user first. If any ADMIN exists, it **aborts** (no changes).
- If the target email already exists (any role), it **aborts** (no automatic promotion).
- Hashes the password with the same Argon2id config used by `AuthService`.
- Runs the create inside a Prisma transaction.

## Required environment variables
Set these in your shell/session only (do not commit them, do not paste them in chat):

- `DATABASE_URL` = target PostgreSQL connection string (local/staging/production as intended)
- `ADMIN_BOOTSTRAP_EMAIL` = admin email
- `ADMIN_BOOTSTRAP_NAME` = admin display name
- `ADMIN_BOOTSTRAP_PASSWORD` = strong password (min 8 chars; use a strong secret)

## Run (from repo root)
1. Ensure dependencies are installed and Prisma client is generated (normal project setup).
2. Set the env vars securely in your terminal session.
3. Run:

```powershell
pnpm --filter @skillbridge/api admin:bootstrap
```

## PowerShell example (set vars in-session only)
```powershell
$env:DATABASE_URL = "<YOUR_TARGET_DATABASE_URL>"
$env:ADMIN_BOOTSTRAP_EMAIL = "<ADMIN_EMAIL>"
$env:ADMIN_BOOTSTRAP_NAME = "<ADMIN_NAME>"
$env:ADMIN_BOOTSTRAP_PASSWORD = "<STRONG_PASSWORD>"
pnpm --filter @skillbridge/api admin:bootstrap
```

## Expected output (non-sensitive)
- `OK: ADMIN account created successfully.` — created
- `ABORTED: An ADMIN account already exists. No changes were made.` — no changes
- `ABORTED: The target email already exists with role ... No changes were made.` — no changes

## After running
- Remove/clear the shell env vars (close terminal or unset them).
- Log in via the normal SkillBridge `/login` page in Chrome using the admin account.
- Do not run this command repeatedly unless you understand the abort conditions.

## Notes
- This script does **not** promote existing users and does **not** expose any HTTP endpoint.
- For production, point `DATABASE_URL` only to the intended production DB and run it yourself from a secure machine.
