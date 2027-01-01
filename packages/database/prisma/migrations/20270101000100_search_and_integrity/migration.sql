-- Full-text search over checked domains.
CREATE INDEX "Domain_search_idx" ON "Domain" USING GIN (to_tsvector('simple'::regconfig, replace("name", '.', ' ') || ' ' || "name" || ' ' || coalesce("title", '') || ' ' || coalesce("description", '') || ' ' || coalesce("organization", '')));

-- The audit log is append-only for every application path. The HMAC chain detects changes made by a database owner.
CREATE FUNCTION audit_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'AuditEvent is append-only'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION audit_append_only();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();

-- Money can never be negative, and refunds are positive.
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_amount_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount_positive" CHECK ("amountMinor" > 0);
