# Administrator manual

[Your duties](#your-duties) · [Getting in](#getting-in) · [Pages](#pages) · [Users and permissions](#users-and-permissions) · [Common work](#common-work) · [Audit log](#audit-log) · [Incidents](#incidents) · [Backup](#backup-and-recovery) · [Weekly routine](#weekly-routine)

## Your duties

- Give people the smallest role that does their job.
- Decide reviews on evidence that you have seen.
- Keep customer data inside the system. Treat exports as confidential.
- Approve AI drafts, content, campaigns and budgets only after you read them.
- Never describe a website as safe on behalf of Search-it.

## Getting in

Create the first administrator with `admin:create` ([installation](../development/installation.md)). Turn on two-step verification in **Settings**, then open **Staff area**. For sensitive actions you enter a new code, which lasts 10 minutes.

![Staff overview](../../assets/screenshots/admin/01-overview.jpg)

## Pages

| Page | Use it to |
|---|---|
| Overview | See what waits for someone: reviews, tickets, drafts, approvals |
| Accounts | Find people, change roles, disable an account with a reason |
| Reviews | Decide directory requests and abuse reports, read recent checks |
| Monitoring | See due and failed monitors and recent alerts |
| Analytics | Usage, growth, and where checks start |
| AI drafts | Request, approve or reject AI drafts; see use and cost |
| Security | Events, incidents, accounts without two-step verification |
| Audit log | Search every staff action and verify the chain |
| System | Integration status, jobs, settings, exports |

## Users and permissions

| Role | Can |
|---|---|
| Support | See accounts, work in the CRM and answer tickets, use AI drafts |
| Editor | Write content and send it for review |
| Marketer | Plan campaigns, write content, see contacts and analytics, use AI drafts |
| Finance | Run billing and see analytics |
| Security | Handle events and incidents, read the audit log, decide reviews, see accounts and system state |
| Admin | Everything, including approving and publishing content, approving campaigns, changing roles and settings, and exports |

![Choosing roles](../../assets/screenshots/admin/03-roles.jpg)

## Common work

**Give someone a role.** Accounts > the person > choose roles > Save roles. Their sessions end, and they must use two-step verification. Give the smallest role that does the job. The last administrator cannot be removed.

**Decide an abuse report.** Confirm it only when you have seen evidence yourself. A confirmed report makes that domain High risk on its next check.

**Approve a directory request.** Control of the domain is already proven. Check that the organisation name really belongs to that domain. The listing ends by itself when the DNS record is missing for seven days.

**Read integration states.** *Ready* means the credentials are present and match the mode. *Sandbox* means no real money moves. *Not configured* means credentials are missing. *Unavailable* means the product does not support it. The last automatic check is shown beside each one.

**Limit AI spending.** System > Settings > Monthly AI limit. At the limit, AI stops and rule-based answers continue.

**Work with customers, content and campaigns.** See [CRM](crm.md), [content](cms.md), [marketing](marketing.md) and [billing operations](billing.md).

## Audit log

Every staff action is recorded with the person, time and target. Search by action, person or target. **Check the chain** confirms that no entry was changed or removed.

![Audit log](../../assets/screenshots/security/03-audit-log.jpg)

## Incidents

Open **Security > Incidents** as soon as you suspect a problem, and add notes while you work. Follow [incident response](../security/incident-response.md).

![Security centre](../../assets/screenshots/security/01-security-centre.jpg)

## Backup and recovery

Backups are made on the server, not in this area. See [backup and recovery](../operations/backup-and-recovery.md). Practise a restore before you need one.

## Weekly routine

- Clear the reviews and tickets.
- Read high security events.
- Verify the audit chain and keep the newest hash somewhere else.
- Check that the last backup exists.
