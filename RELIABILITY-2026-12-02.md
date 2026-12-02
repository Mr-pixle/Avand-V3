# AVAND V3 — Reliability update (2026-12-02)

## Deployment

Stop the existing Avand Node service (not PostgreSQL), keep its `.env`, database and persistent backup directory, replace `web-dist` and `server-dist` with the release versions, then restart Avand and refresh the browser. Startup creates the new `activity_log` table and indexes without changing existing project records. No production database was accessed during development.

## Backup architecture

The scheduler checks at startup and once per minute. A verified snapshot is due approximately every 24 hours; unsuccessful attempts with no viable backup retry after five minutes while the server is running. It shares a PostgreSQL advisory lock and process-local gate with the existing backup/restore API. Portable snapshots use repeatable-read isolation, AES-GCM authentication and a re-read/decrypt/validate step. Native PostgreSQL archives use a consistent pg_dump snapshot, full pg_restore decoding and SHA-256. These are separate consistent snapshots taken during the same daily run, not identical transaction timestamps. Native tools are detected at standard installation paths or set explicitly. The backup works while ordinary application requests continue.

The default storage is `<server service account home>/Avand-Backups/<database>`; Docker Compose uses a persistent `avandbackups` volume. Set `AVAND_BACKUP_DIR` to a dedicated protected disk or accessible network share, `AVAND_BACKUP_RETENTION_DAYS` (30 by default), and optionally `AVAND_BACKUP_PASSPHRASE`. Without a configured passphrase, Avand creates `.backup-key`; secure and escrow it separately. The portable archive is encrypted; native `.dump` files require storage-level encryption and restricted ACLs. Set `AVAND_PG_DUMP` and `AVAND_PG_RESTORE` to matching PostgreSQL tools if automatic detection cannot find them. Configure a separate secure backup of host `.env`, TLS keys, and integration credentials if needed; these are not part of portable archives. Keep the backup directory outside the web root and deployment directory. Native dump includes all PostgreSQL tables, including auth/session tables; revoke old sessions before using a native restored DB as a live server.

For portable recovery, use CEO → Settings → Backup & Restore, supply the existing archive passphrase, preview/validate, confirm RESTORE and select a distinct recovery passphrase. The existing recovery snapshot and transaction preserve the destination if restoration fails. Legacy portable backups remain supported (new activity/metadata fields are optional). For a `.dump`, verify the `.sha256`, restore using official pg_restore into an isolated empty database, verify project/task/user/attachment/audit counts and revoke sessions before cutover. The existing portable UI still enforces the 128 MB limit; larger instances require native recovery. An automated backup is not a continuous replication or disaster recovery guarantee: the service must be active, storage reachable, and a separate protected/off-host copy is recommended.

## Structured activity

The `activity_log` table records entity-level changes in the same authoritative PostgreSQL transaction as the business operation. Entries store ID, timestamp, actor ID and username, action, module, entity/project/task IDs, result, and changed previous/new values. Credentials and binary content are excluded/redacted or represented by size/hash. Login/logout, credential management, backup/restore, rejected actions and unexpected operation failures have structured entries. The CEO-only endpoint and existing AuditLog screen provide paginated read access without exposing raw sensitive logs to ordinary users. Existing legacy audit and Team Activity remain unchanged. Restore transfers source records and stores the destination activity history in the encrypted recovery snapshot.

## Whiteboards

Two concrete defects in the previous code were identified: `crypto.randomUUID()` was unavailable on insecure LAN origins, and a server revision delivered while saving could be misidentified as a conflicting edit. Replaced IDs with a cryptographically random LAN-compatible helper; reconciled save/response-loss and revision checks; avoided repeatedly serializing complete scenes on canvas callbacks; added bounded requests and retry/loading states, and a guarded explicit return to the board list. Stored scenes remain unchanged and optimistic locking protects against overlapping saves. Not live multi-user drawing; production-specific intermittent errors not reproduced beyond these defects.

## Verification

- TypeScript check and production build succeeded; all 17 automated regression suites passed.
- PostgreSQL 18 local isolated QA: scheduler created and verified encrypted portable and native archives, duplicate tick skipped, SHA-256 verified, application archive restored to a fresh destination with project/task/user, credential, attachment, metadata and audit data. Existing recovery rollback test forced a database error and confirmed no partial restore or session loss. Source and target were synthetic. API tests verified actor, before/new values, failed authorization, credential redaction and ordinary audit access denial.
- Separate native restore into fresh PostgreSQL DB confirmed 1 project, 1 task, 1 file, 10 structured activity records. Audit query on that small fixture completed in approximately 0.1 ms; not a production scale benchmark.
- Headless browser QA with synthetic data passed communications, comments, attachments, retries, membership and responsive scrolling. Whiteboard tests passed create without randomUUID, shape save, close/reopen, transient 503 retry, and 1,500-element scene load. Existing role/revision test covers stale edits and unauthorized users. No live company or 24-hour wall-clock soak test was performed; scheduler due-time and immediate execution were exercised.

## Post-deployment checks

Check CEO → Settings → Backup & Restore for the last verified timestamp and backup files; ensure the native dump is present if required. Test a new board, edit and reopen it. Check Admin → AuditLog → System Activity after one test project update. Monitor disk space, backup status, and resource overhead on the actual server; schedule periodic test restores on a separate database.
