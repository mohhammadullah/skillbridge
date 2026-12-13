# SEC-03 — Backup & Restore Runbook

## What was drilled (2026-12-13, local staging-equivalent cluster)

A full logical backup/restore cycle against the local PostgreSQL 19 cluster
used for staging verification (`localhost:5432`, database `skillbridge`) —
**no production database, credential, or data was involved**:

1. `pg_dump -Fc` of the source database → 7.45 MB dump in 1.9s.
2. Restored into a brand-new isolated database (`sec03_restore_<ts>`) with
   `pg_restore --exit-on-error` in 14.7s.
3. Row-count verification source vs restored — identical for `users` (20),
   `services` (3), `service_categories` (2), `bookings` (5),
   `conversations` (0), `payments` (1).
4. Restored database dropped and dump file deleted after verification
   (0 leftover `sec03_restore_*` databases confirmed).

This proves the dump/restore mechanism end-to-end (including that Prisma
migrations recorded in `_prisma_migrations` ride along in a full dump).
It is a **mechanism drill on a small dev dataset**, not a production RPO/RTO
measurement.

## Operator procedure (staging, then production when approved)

```bash
# 1. Logical backup (custom format). PGPASSWORD from the environment's
#    secret store — never commit it, never paste into tickets/logs.
pg_dump -h <host> -p 5432 -U <user> -d <db> -Fc -f skillbridge-<env>-<yyyymmdd>.dump

# 2. Ship the dump to object storage OFF the machine (encrypted, versioned).
#    Suggested retention: daily × 14d, weekly × 8, monthly × 6 (adjust to policy).

# 3. Restore drill (quarterly, and before any release with migrations):
#    createdb skillbridge_restore_test
#    pg_restore -d skillbridge_restore_test --no-owner --exit-on-error <dump>
#    # verify: row counts per critical table, `prisma migrate status`,
#    # SELECT 1 readiness probe against the restored DB, reconciliation count.
#    dropdb skillbridge_restore_test; delete the local dump copy.

# 4. Real restore (incident): point a NEW service instance at the restored
#    database first; only switch traffic after smoke checks pass.
#    Never restore over a live database in place without a verified dump first.
```

## RPO / RTO (targets, to be confirmed against the managed provider)

- **RPO:** ≤ 24h with daily dumps (tighten to hourly WAL archiving if the
  managed provider offers it — check the provider's PITR option first, it is
  preferable to file dumps where available).
- **RTO:** ≤ 2h for a logical restore of current production size
  (drill restore of the dev set took ~15s; production volume will dominate —
  re-measure at the first production-sized drill).

## Limitations & operator actions

- This host’s PostgreSQL Windows service was stopped at drill start and had to
  be started via `pg_ctl` (service start needs elevation) — on the managed
  staging/production databases this does not apply, but the runbook assumes
  `pg_dump`/`pg_restore` ≥ 16 are on PATH for the operator.
- Managed-provider snapshots/PITR (if enabled on the provider) supersede file
  dumps; file dumps remain the portable fallback. Confirm which the current
  staging/production databases provide before relying on either in an incident.
- **Never** run this drill against production credentials from a dev machine
  without a change ticket; production restores are incident procedures.
