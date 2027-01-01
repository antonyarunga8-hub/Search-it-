# Incident response

1. **Record.** Open an incident under **Admin > Security**. Add notes as you go; each is dated and signed.
2. **Contain.** Choose what fits:
   - Disable an account under **Accounts**. This ends its sessions.
   - Rotate the affected provider key at the provider, update `.env`, and restart the API and worker.
   - Turn off registration or AI under **System**.
   - Stop the worker to pause scheduled checks and renewals.
3. **Investigate.** Filter the audit log by person or action. Choose **Verify the chain** before you rely on it. Security events show failed sign-ins, lockouts and payment mismatches.
4. **Recover.** Restore data if needed, following [backup and recovery](../operations/backup-and-recovery.md).
5. **Tell people.** If personal data was exposed, ask a lawyer about your duties. In Kenya the Data Protection Act requires notice to the Data Commissioner within 72 hours; other countries have similar rules.
6. **Learn.** Close the incident with the cause and the change that prevents a repeat.

| Key exposed | Do |
|---|---|
| `DATABASE_URL` password | Change it in PostgreSQL, restart, review the audit log |
| `ENCRYPTION_KEY` | Change it and have every user set up two-step verification again. There is no automatic re-encryption |
| `AUDIT_KEY` | Export and archive the log, then change the key. Older entries will no longer verify with the new key |
| Payment or AI key | Revoke it at the provider first |
