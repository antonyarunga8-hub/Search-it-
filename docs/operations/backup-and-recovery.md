# Backup and recovery

Back up three things: the database, the media files, and `.env`. Keep `.env` apart from the database backup, because the keys in it unlock the data.

## Database

```bash
DATABASE_URL=postgresql://... BACKUP_DIR=/backups infrastructure/backup/backup.sh
```

The script writes a compressed dump, checks that it can be read, adds a checksum and removes copies older than `KEEP_DAYS` (30). Run it daily from cron and copy the files to another location. Backups contain personal data, so encrypt them where they are stored.

With Docker Compose, mount `infrastructure/backup` into the `postgres` container, or copy it in as the CI drill does.

## Restore

```bash
createdb restored
RESTORE_URL=postgresql://.../restored infrastructure/backup/restore.sh /backups/search-it-....dump
```

The script verifies the checksum and refuses a database that already has tables. Then:

1. Point `DATABASE_URL` at the restored database and use the original `ENCRYPTION_KEY` and `AUDIT_KEY`.
2. Start the API, sign in, and open **Audit log > Verify the chain**.
3. Compare recent payments with each provider, because payments made after the backup are missing. Stripe can send recent events again from its dashboard.
4. Start the worker last. It resumes monitoring and renewals.

## Targets

With daily backups you can lose up to 24 hours of data. For less, use a managed PostgreSQL service with point-in-time recovery. CI restores a backup on every change; also practise with your own data.
