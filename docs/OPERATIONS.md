# FitCalc operations

Plain notes for running FitCalc and keeping its data safe. Nothing here is automated for you: backups and checks run only if you schedule them.

## What is stored

All FitCalc data lives in one SQLite file:

- Path: `DB_PATH`, resolved from the project root; default `var/fitcalc.sqlite`.
- Journal mode: WAL with `synchronous = NORMAL` (safe with WAL) and `wal_autocheckpoint = 1000`. Expect `fitcalc.sqlite`, `fitcalc.sqlite-wal` and `fitcalc.sqlite-shm` side by side while the app runs.
- Tables: `users`, `sessions`, `weigh_ins`, `meals`, `user_state`, `barcode_cache`, `search_cache`.

The file holds real user data: account emails and password hashes. It does not hold API keys; those come from `.env` / the environment.

## Backup

From the project root:

```sh
npm run backup
# or, with options:
node --disable-warning=ExperimentalWarning scripts/backup.mjs --db var/fitcalc.sqlite --out backups --keep 7
```

- `--db` defaults to `$DB_PATH`, then `var/fitcalc.sqlite`. Note that the app reads `DB_PATH` from `.env`, but this script reads only the process environment, so pass `--db` or export `DB_PATH`.
- `--out` defaults to `backups` (created if missing).
- `--keep` is how many backups to retain, newest first; default 7. `0` (or less) keeps everything.

It produces `fitcalc-YYYYMMDD-HHMMSS.sqlite` (UTC timestamp), as a standalone database built with `VACUUM INTO`. That is a consistent point-in-time snapshot, safe to take while the app is running, and it includes committed data that is still sitting in the WAL. The copy is then opened and checked with `PRAGMA integrity_check`; a copy that fails the check is deleted and the command exits non-zero.

Treat every backup as sensitive: it contains account emails and password hashes. Encrypt it at rest if the host or backup location is shared, and restrict permissions (`chmod 600`, or an ACL on Windows). Never put backups in a web-served directory.

### Scheduling

No scheduler is configured by the app. Pick one:

Linux cron (daily 03:17, keep 7):

```cron
17 3 * * * cd /srv/fitcalc && /usr/bin/node --disable-warning=ExperimentalWarning scripts/backup.mjs --db var/fitcalc.sqlite --out /var/backups/fitcalc --keep 7 >> /var/log/fitcalc-backup.log 2>&1
```

Windows Task Scheduler (daily 03:17):

```bat
schtasks /Create /SC DAILY /ST 03:17 /TN "FitCalc backup" /TR "cmd /c cd /d C:\fitcalc && node --disable-warning=ExperimentalWarning scripts\backup.mjs --out C:\backups\fitcalc --keep 7"
```

## Restore

Never restore over a running instance.

1. Stop the app (and anything else using the database).
2. Keep the current file: copy `fitcalc.sqlite` to `fitcalc.sqlite.before-restore`.
3. Copy the chosen backup over `DB_PATH` (same file name).
4. Delete stale `fitcalc.sqlite-wal` and `fitcalc.sqlite-shm` next to it; a WAL from the old file must not be replayed onto the restored one.
5. Start the app.
6. Verify `GET /api/ready` returns 200 with `"database": true`.
7. Sign in and check one weigh-in, so you know the restored data is readable and plausible.

## Recovery objectives

With a daily backup the worst case is losing up to 24 hours of changes (RPO), and recovery is a manual file copy that should take minutes (RTO). These are defaults you choose by how often you schedule the job, not guarantees. A copy only exists if the job actually ran.

## Rolling back a deployment

Deploy the previous container image, or `git revert` the last commit, then restart. Schema changes are forward-only: the schema version lives in `PRAGMA user_version`, and `openDatabase` refuses to open a database created by a newer version. So rolling the app back to a build that expects an older schema requires restoring a backup taken with that older version first. Check the backup's version with `PRAGMA user_version` if you are unsure.

## Common failures

- `SQLITE_BUSY`: another process holds a write lock. The app sets `busy_timeout` to 5s, so this should be rare; check for a second app instance, a backup tool, or a stuck shell holding the file open.
- App exits at startup about configuration: `.env` is missing or incomplete. Copy `.env.example` to `.env` and fill in the values.
- Health check fails (`/api/ready` not 200, or `/api/health` shows a provider as not configured): the process is down, the database is unreadable, or an API key is missing. `/api/ready` checks the database; `/api/health` reports which providers are configured.
- Reading logs: each request writes one JSON line to stdout with `time`, `requestId`, `method`, `path`, `status`, `ms`, a hashed `ip`, `signedIn` and `code`. Filter on `"status":5` for server errors and on `"code"` for the app's error identifier; `requestId` also appears in the `x-request-id` response header and in JSON error bodies. Security events are separate single-line JSON records with `"level":"warn"` and an `event` name (`auth.login_failed`, `auth.login_locked`, `http.origin_rejected`, `http.content_type_rejected`, `rate_limit.*`, `auth.password_changed`, `account.deleted`); they carry the request id and hashed IP only, never emails, passwords, tokens or bodies. Every 5xx log line includes the request id. Fatal `uncaughtException` / `unhandledRejection` entries are logged before the process attempts graceful shutdown and exits 1.

## Secret hygiene

Never copy `.env` into a backup directory or bake it into a container image. Backups contain user data, not API keys; keep the two separate so a leaked backup does not hand over provider credentials.
