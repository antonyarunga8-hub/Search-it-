# Administrator manual

## Getting in

Create the first administrator with `admin:create` ([installation](../development/installation.md)). Turn on two-step verification in **Settings**, then open **Staff area**. For sensitive actions you enter a new code, which lasts 10 minutes.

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

## Common work

**Give someone a role.** Accounts > the person > choose roles > Save roles. Their sessions end, and they must use two-step verification. Give the smallest role that does the job. The last administrator cannot be removed.

**Decide an abuse report.** Confirm it only when you have seen evidence yourself. A confirmed report makes that domain High risk on its next check.

**Approve a directory request.** Control of the domain is already proven. Check that the organisation name really belongs to that domain. The listing ends by itself when the DNS record is missing for seven days.

**Read integration states.** *Ready* means the credentials are present and match the mode. *Sandbox* means no real money moves. *Not configured* means credentials are missing. *Unavailable* means the product does not support it. The last automatic check is shown beside each one.

**Limit AI spending.** System > Settings > Monthly AI limit. At the limit, AI stops and rule-based answers continue.

## Weekly routine

- Clear the reviews and tickets.
- Read high security events.
- Verify the audit chain and keep the newest hash somewhere else.
- Check that the last backup exists.
