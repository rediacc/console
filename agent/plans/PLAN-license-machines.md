# PLAN: one license covers 5 machines at the same time, and every new machine is free for its first 7 days

Status: approved -- operator order of 2026-12-23, passed on by the lead: "Yes, build it and implement them all here. Not in main session."; LM1, LM3 to LM8, LM10 to LM13, LM15 and LM16 are built as patches and land through lease cyber-1121; LM9 waits for lease 1779; no live box is started
Depends-On: no-dep -- it replaces landed rules; PLAN-restore-kinds.md is needed only by phase 6 and is named at those boxes
Priority: P1 -- a lost machine blocks its own recovery for up to 5 hours today, and the printed rule and the built one differ
Concurrency: parallel -- one writer builds the phases in order; lease 1779 joins on top; only LM9 comes after it
Live-Proof: bench, hostinger -- bench serves the account Worker and the portal (LP-bench); hostinger renews with the new renet (LP-hostinger); the two-machine proof runs on the VM fleet (LM-L2)
Owns: agent/plans/PLAN-license-machines.md, packages/shared/src/subscription/constants.ts, packages/shared/src/subscription/machine-rule.ts, packages/shared/src/subscription/__tests__/machine-rule.test.ts, packages/shared/src/subscription/index.ts, packages/shared/src/subscription/plan-limit-table.ts, packages/shared/src/subscription/__tests__/plan-limit-table.test.ts, private/account/tests/integration/never-stops.test.ts, private/renet/pkg/license/never_stops_test.go, private/account/src/services/subscription.service.ts, private/account/src/services/licensed-machines.ts, private/account/src/routes/machine-actions.ts, private/account/src/routes/subscriptions.ts, private/account/src/services/monthly-machines.ts, private/account/src/services/effective-limits.ts, private/account/src/services/billing.service.ts, private/account/src/services/eligibility.service.ts, private/account/src/pricing/plan-resolver.ts, private/account/src/services/root.service.ts, private/account/src/services/value-statement.service.ts, private/account/src/services/funnel.service.ts, private/account/src/services/abuse/eligibility-tier.ts, private/account/src/services/abuse/linkage.service.ts, private/account/src/routes/license.ts, private/account/src/routes/portal.ts, private/account/src/routes/root.ts, private/account/src/routes/test.ts, private/account/src/dto/license.dto.ts, private/account/src/dto/subscription.dto.ts, private/account/src/types/subscription.ts, private/account/src/errors.ts, private/account/src/db/schema.ts, private/account/drizzle/**, private/account/tests/integration/license-machines.test.ts, private/account/tests/integration/machine-limits.test.ts, private/account/tests/integration/monthly-machines-order-form.test.ts, private/account/tests/integration/license-renew.test.ts, private/account/tests/integration/license.test.ts, private/account/tests/unit/effective-limits.test.ts, packages/shared/src/subscription/repo-license.ts, packages/shared/src/subscription/types.ts, .ci/config/destructive-migrations-baseline.json, private/account/web/src/lib/page-docs.ts, packages/shared/src/subscription/rule-registry.ts, packages/shared/src/subscription/rule-registry-statements.ts, packages/shared/src/subscription/rule-number-words.ts, packages/shared/src/subscription/license-rule-values.ts, packages/shared/src/subscription/license-rule-values.generated.json, packages/shared/src/subscription/__tests__/prose-numbers.test.ts, scripts/gates/check-rule-registry.ts, private/account/src/pricing/quote-text.ts, private/account/src/routes/pricing-public.ts, private/account/tests/pricing/plan-resolver.test.ts, packages/www/src/components/pricing/quote-reasons.ts, private/account/src/services/machine-notices.service.ts, private/account/src/services/retention-sweep.service.ts, private/account/src/services/abuse/mailers.ts, private/account/src/email/templates/machines.ts, private/account/src/email/templates/abuse.ts, private/account/src/services/email.service.ts, private/account/src/services/event-log.service.ts, private/account/src/i18n/locales/**, private/account/src/entry/cloudflare.ts, private/account/src/entry/node.ts, private/account/scripts/email-preview.ts, private/account/tests/integration/machine-notices.test.ts, private/account/tests/unit/email-snapshots.test.ts, private/renet/pkg/license/**, private/renet/cmd/renet/backup_license.go, private/renet/cmd/renet/repository_limits.go, private/renet/pkg/i18n/locales/**, packages/shared/src/renet-contract/data/**, .ci/rediacc_ci/private/license_e2e.py, private/renet/tests/system/subscription_e2e_test.go, private/renet/tests/conftest.py, packages/cli/src/services/account/**, packages/cli/src/services/executor/license-recovery.ts, packages/cli/src/services/executor/repo-license-context.ts, packages/cli/src/services/repo-migrate-license.ts, packages/cli/src/services/tofu/provision.ts, packages/cli/src/services/cluster/**, packages/cli/src/commands/machine/**, packages/cli/src/commands/subscription*.ts, packages/cli/src/commands/doctor-subscription.ts, packages/cli/src/commands/backup-restore-license.ts, packages/cli/src/services/__tests__/license-machines.test.ts, packages/cli/src/services/cluster/__tests__/cluster-machines.test.ts, packages/cli/src/i18n/locales/**, packages/shared/src/config-schema/state-schema.ts, packages/shared/src/cli-contract/**, packages/shared/src/mcp/**, packages/ai-knowledge/**, packages/cli/src/commands/plan-machines.ts, packages/cli/src/commands/subscription.ts, packages/cli/src/commands/auth.ts, packages/cli/src/commands/repo-migrate.ts, packages/cli/src/commands/backup.ts, packages/cli/src/commands/backup-restore-test.ts, packages/cli/src/services/jobs/steps-support.ts, packages/cli/src/services/executor/proxy-client.ts, packages/cli/src/services/serve/**, packages/cli/src/config/**, .ci/rediacc_ci/drills/license.py, .ci/rediacc_ci/tests/test_drills_backup_license.py, packages/e2e-tests/tests/kube/24-cluster-licensing.test.ts, packages/www/src/content/docs/*/cli-application.md, packages/ai-knowledge/generated/**, .claude/skills/rdc/reference.md, packages/cli/src/commands/machine/provision.ts, packages/cli/src/commands/cluster/**, packages/cli/src/commands/repo-backup.ts, packages/cli/src/commands/__tests__/license-contact-first-machine.test.ts, .ci/rediacc_ci/ops/linode_cluster_validation.py, packages/cli/src/services/account/client-machine-id.ts, packages/cli/src/commands/machine/register.ts, packages/cli/src/commands/__tests__/license-contact-notice.test.ts, private/account/src/services/free-license.service.ts, private/account/src/services/terms.service.ts, packages/cli/src/services/account/license-contact.ts, packages/cli/src/services/feedback/send.ts, packages/cli/src/services/server/install.ts, packages/cli/src/services/preview/deps.ts, private/account/src/services/abuse/**, private/account/drizzle/0237_licensed_machines.sql, private/account/web/src/i18n/locales/**, private/account/web/src/api/**, .ci/tutorials/**, .ci/rediacc_ci/drills/**, .ci/rediacc_ci/private/**, .ci/rediacc_ci/dev/proof_cycle.py, private/account/web/src/lib/guid-names.ts, private/account/web/src/i18n/locales/*/admin.json, private/account/e2e/tests/04-machines/04-01-machines.test.ts, private/account/web/src/components/machines/**, private/account/web/src/pages/MachineSlots.tsx, private/account/web/src/pages/Machines.tsx, private/account/web/src/components/MachineLimits.tsx, private/account/web/src/components/inventory/UsageStrip.tsx, private/account/web/src/pages/UsageOverview.tsx, private/account/web/src/api/types.ts, private/account/web/src/api/endpoints.ts, private/account/web/src/i18n/locales/*/machines.json, private/account/web/src/i18n/locales/*/dashboard.json, private/account/web/src/i18n/locales/.translation-hashes.json, .ci/rediacc_ci/enterprise/onboarding.py, .ci/rediacc_ci/tests/test_enterprise_add.py, private/account/src/services/machine-limits.ts, private/account/src/services/delegation-cert.service.ts, private/account/src/services/onprem-subscription.service.ts, private/account/src/services/license-signer.service.ts, private/account/src/services/preview-certifier.service.ts, private/account/src/routes/delegation.ts, private/account/src/routes/on-premise-status.ts, private/account/tests/integration/onprem-machines.test.ts, private/account/tests/integration/delegation-expired.test.ts, private/account/src/middleware/executor-on-behalf.ts, private/account/src/routes/proxy.ts, private/account/src/dto/proxy.dto.ts, private/account/tests/integration/on-premise-routes.test.ts, packages/cli/src/services/account/account-client.ts, packages/cli/src/services/account/executor-principal.ts, packages/cli/src/services/serve/auth.ts, packages/cli/src/services/serve/server.ts, packages/cli/src/services/serve/sessions.ts, packages/cli/src/services/serve/mcp-call-dispatch.ts, packages/cli/src/services/serve/unattended-work.ts, packages/www/src/content/docs/*/on-premise.md, packages/www/src/content/docs/*/proxy-and-executor.md, private/account/src/routes/on-premise-index.ts, private/account/src/routes/executor-account.ts, private/account/tests/integration/onprem-act-for-caller.test.ts, packages/cli/src/services/serve/command-dispatch.ts, packages/cli/src/services/serve/__tests__/license-principal.test.ts, packages/shared/src/subscription/__tests__/old-machine-rule-gone.test.ts, private/account/src/constants.ts, .ci/rediacc_ci/drills/license_machines.py, .ci/rediacc_ci/ops/machine_dates.py, .ci/rediacc_ci/testrun/onprem_suites/machines.py, .ci/rediacc_ci/testrun/onprem_stack.py, .ci/rediacc_ci/testrun/onprem_license.py, .ci/rediacc_ci/testrun/start_account.py, .ci/rediacc_ci/quality/test_file_orphans.py, .ci/rediacc_ci/tests/test_drills_license_machines.py, .ci/rediacc_ci/tests/test_ops_machine_dates.py, .ci/rediacc_ci/tests/test_onprem_suite_machines.py, .ci/rediacc_ci/deploy/served_everywhere.py, .ci/rediacc_ci/tests/test_deploy_served_everywhere.py, packages/cli/src/services/account/license.ts, packages/cli/src/services/account/license-batch.ts, packages/cli/src/services/account/license-machine.ts, packages/cli/src/services/account/__tests__/license-request-fields.test.ts, private/account/tests/integration/license-stores-no-more.test.ts, private/account/drizzle-held/0237_drop_old_machine_rule.sql, private/renet/cmd/renet/repository_license_scan.go, private/renet/pkg/license/types.go, .ci/scripts/private/license-mint/main.go
Owner: d778be9d
Updated: 2026-12-23
First-Seen: 2026-12-23

## The rule

- One license covers up to 5 machines at the same time that run the customer's apps. Every new machine is free for its first 7 days.
- New machines at once: as many as the plan covers, never more than 100 without an order.
- Machines without charge: Free account 2, free Professional 3 (1 while provisional). Enterprise: 5 per license, or the number of the order.
- Over the plan, the same on every plan: whatever runs, restarts, renews, is backed up or is restored as one's own data goes on, always. New work waits on the extra machines at once and on all machines after 30 days. Notices on day 0, 7 and 23. The customer may choose the extra machines; without a choice they are those added last.
- Removing a machine frees its place at once, and what runs on it goes on. Undo within 24 hours. Afterwards it can return after 7 days, earlier only through support. Only an owner or admin removes, after a warning, and a mail follows. One exception: whoever added a machine, a person or a build job, may give it back during its first 7 days, without a mail, and may undo that.
- The 5 hours, the slot as a gate, the calendar month, "3 per slot", the start date 2027-01-17 and the "license moves" design are deleted. Nothing of them stays beside the new rule.

Sources: `/tmp/cyber-work/enterprise-price/licence-rules.md` (round 3) and `/tmp/cyber-work/legal/licence-contact.md`. Where they differ, the legal file wins; the differences are listed next.

### Where the legal file changed the rule

| # | Rule text | Now, after the legal file |
|---|---|---|
| W1 | A sixth new machine is refused | Refused for new work only. Restoring own data passes on any machine, whatever the numbers say |
| W2 | A removed machine gets no renewals, "its backups will stop" | Nothing stops. Its licenses renew on (lead, 2026-12-23), so the hosted backups of its copies never pause, and from day 7 the machine returns by itself with its next renewal or backup and counts again. The dialog says that instead |
| W3 | First notice when the machine starts to count | One notice more, on day 5 of a new machine that will be extra |
| W4 | Day 30 comes without exception | The customer can dispute the count. From the message on nothing waits and no day passes, until a person has answered |
| W5 | Push of a backup to the customer's own machine needs a valid license | It goes on with an ended license |
| W6 | Portal lists machines by name | Names stay in the encrypted settings. A label is stored only when the customer types one; mails use it, else a short code |
| W7 | No end for the records | 13 months after the last activity: machine record, setup rows, machine code in the license chain. No IP address is recorded any more |
| W8 | The workstation's raw ID travels with each license | Dropped, and the server discards it when an older CLI sends it. Dropping was chosen over a keyed hash, since nothing about a license needs it. The abuse signal "same workstation" goes with it |
| W9 | The license file holds the issuer's email address | Dropped as well. The company name stays |

### What the final Terms 6.5 add (lease 1779, passed on by the lead)

- **"This count is wrong"** is a button in the portal for an owner or admin. It counts from the message, not from the day support acts. One dispute is open at a time per account, until a person answers. Support enters an email with the date it arrived, also after day 30. After the answer the days that were left go on.
- **The 30 days run from the first mail**, which names the extra machines and the day. If it cannot be sent, the clock does not start, and it is tried again every hour. A reminder must have gone out before the day comes; one that goes out late moves the day, so that 7 days are always left. The extra machines wait from the start, with or without a mail.
- **An app moves onto a covered machine at any time**, also after day 30, since that can only bring the count down (decided by the lead). A move onto an extra, a new or an unknown machine waits like other new work. The server knows a move by its own records: the same app was licensed on another machine before.
- **A machine stops counting on the day its license is due.** An earlier version of this plan counted it one day longer. Now only the clock is forgiving: a renewal up to a day late does not start the 30 days again.
- On an own server without a mail server no mail goes out, so the 30 days never start there. Only the extra machines wait.

The separate question about usage data (telemetry) is not part of this plan; it belongs to the partners session.

## What was confirmed in the code

Read at console 565a1c934b, account 7a9fe7d9, renet a4d3f541.

| Fact | Where |
|---|---|
| The slot rows die after 5 hours, and any row gives the right to new work, also one that a renewal over the limit made | private/account/src/services/subscription.service.ts, `claimMachineSlotHard`, `touchActivationSoftClaim`, `pruneStaleActivations` |
| `max_activations` is the number of licenses on a paid plan (all limits scale by it) and the number of machines on a free one | private/account/src/services/effective-limits.ts |
| A restore asks for its license as a copy: a new ID with the family of the original. The server cannot tell it from a fork | packages/cli/src/services/executor/repo-license-context.ts, commands/backup-restore-license.ts |
| Today's `backup_push` goes from machine to machine only and needs a valid license | private/renet/cmd/renet/backup_push.go, pkg/license/tiermap.go |
| Removing the only machine sets the subscription to `inactive`, and hosted backups are then refused | subscription.service.ts `deactivate`, private/account/src/services/backup-storage.service.ts:1509 |
| Neither the CLI nor renet calls `POST /licenses/activate` any more. It alone records the IP address | routes/license.ts, event `machine_activation_refreshed` |
| **Finding a, confirmed and wider:** a served command acts for its caller only when a container handed it a config. An on-premise daemon uses its own token. The on-premise server does not mount the routes for acting for a caller at all, so the CLI change alone is not enough | packages/cli/src/services/serve/command-dispatch.ts `withContainerPrincipal`, private/account/src/routes/on-premise-index.ts |
| **Finding b, confirmed:** `findLatestActive` reads the status and not the end date, and the status turns to `expired` only when a next certificate is issued. The create path therefore answers 409 for a new key | private/account/src/services/delegation-cert.service.ts:509, :222, private/account/src/routes/delegation.ts:144 |
| `packages/www` imports the old constants and the plan table | packages/www/src/components/pricing/** |

**Machine tools already installed.** Versions 4.0.0 and 4.0.1 ship the identical renet (deeca465). It sends the license it holds and the machine code to `/licenses/renew`, nothing else, and reads `license` and an optional `overLimit` back. The new server judges that request by its own records and needs nothing else, so these tools keep renewing, backing up and restoring without a compatibility path. One limit: a CLI (not a machine tool) of 4.0.x does not say that a request is a restore. On an extra machine, or anywhere after day 30, its restore is refused with the text "update rdc". A path for that would cost one guess in the server ("a copy of a family whose machine is gone is a restore") and is not built.

## Design

### One source for the numbers and the judgement

The numbers stand once, in `packages/shared/src/subscription/constants.ts`, under the names agreed with the lead:

| Name | Value |
|---|---|
| `MACHINES_PER_LICENSE` | 5 |
| `NEW_MACHINE_FREE_DAYS` | 7 |
| `NEW_MACHINES_AT_ONCE_MAX` | 100 |
| `OVER_LIMIT_ALL_MACHINES_DAYS` | 30 |
| `REMOVED_MACHINE_RETURN_DAYS` | 7 |
| `REMOVED_MACHINE_UNDO_HOURS` | 24 |
| `FREE_ACCOUNT_MACHINES` | 2 |
| `FREE_PROFESSIONAL_MACHINES` | 3 |
| `FREE_PROFESSIONAL_PROVISIONAL_MACHINES` | 1 |
| `OVER_LIMIT_NOTICE_DAYS` (added here) | 0, 7, 23 |
| `NEW_MACHINE_NOTICE_DAY` (added here) | 5 |
| `MACHINE_RECORD_RETENTION_MONTHS` (added here) | 13 |

Deleted in LM9: `MACHINES_PER_FLOATING_LICENCE`, `MONTHLY_MACHINES_PER_LICENSE`, `MONTHLY_MACHINES_PER_SLOT_NO_CHARGE`, `MACHINE_AUTO_RELEASE_HOURS`, `MACHINE_AUTO_RELEASE_MS`, `FREE_PROFESSIONAL_MACHINES_AT_ONCE`.

`packages/shared/src/subscription/machine-rule.ts` holds one pure function: machines, limits and the time go in; per machine `new`, `covered`, `extra`, `removed` or `lapsed`, the counts, and what waits come out. Server, portal and own servers call it. No other place compares machine numbers.

- **Counted:** older than 7 days, not removed, and with a license that is not past its renewal date.
- **New:** within 7 days of its first license, not removed, with such a license. A renewal never makes a machine new, and neither does a return.
- **Order:** chosen as extra last, then by the time added, then by record number. The first ones up to the plan's number are covered.
- **Time:** the server's clock, in periods of 24 hours. No calendar month, no time zone.

### What the server treats as new work

| Request | New work? |
|---|---|
| License for an app this machine already holds the newest license of, by the server's own chain | No, a refresh. Always passes |
| Renewal | No |
| Restore of own data, said by the request (`purpose: "restore"`), of a family this account owns | No. Recorded as a restore |
| Create, copy, move in, test restore | Yes |

New work is refused when the machine is removed, when the account is over for 30 days, when this machine is extra, or when it would be a new machine too many. A move onto a covered machine skips the second. The order of these four is the order of the texts, so one state gives one message. The check for a new machine writes first and counts after, as today, so of two at once exactly one passes.

### Records

- Table `subscription_activations` keeps its name (15 readers and the shard tools know it) and gets: `added_at`, `new_until`, `licensed_until`, `last_seen_at`, `removed_at`, `removed_by`, `added_by_user`, `added_by_token`, `chosen_extra`, `label`. `activated_at` and `over_limit` go.
- `subscriptions` gets `order_machines`, `order_new_machines`, `over_since`, `over_notified_at`, `over_notices`; `monthly_machines_per_license` goes. The table `monthly_licensed_machines` goes. A new table `machine_count_disputes` keeps each message with its answer.
- The migration only adds, so the server it replaces keeps working while a deploy runs. The old table and columns are dropped by a second file in `drizzle-held/`, which waits for the new server to run everywhere (LM14). Both take their numbers at landing. No customer exists, so rows are converted simply: every present row becomes a counted machine.
- **An agreed number of machines is its own field.** `order_machines` holds the machines a subscription covers when that number was agreed: an order, a partner's test license (10 machines), an approved request for more machines, an own server's certificate. Without it the number is licenses times 5, or the free plan's own. There is no branch for any kind of subscription. New machines at once follow the general rule: as many as covered, at most 100, or `order_new_machines`.
- A subscription becomes active with its first app license and never turns `inactive` because of a machine.
- Error codes: `NEW_MACHINES_REACHED`, `MACHINE_OVER_PLAN`, `ACCOUNT_OVER_PLAN`, `MACHINE_REMOVED`, `MACHINE_ADMIN_REQUIRED`, `MACHINE_DISPUTE_OPEN`. `MAX_MACHINES_REACHED`, `MONTHLY_MACHINES_REACHED` and `RENEWAL_OVER_MACHINE_LIMIT` go, and so do `POST /licenses/activate`, the soft landing after a paid plan and its two mails.

### Where a number of machines is written today

`max_activations` holds licenses. These places wrote it with machines in mind:

| Place | Now |
|---|---|
| Partner's test license, eval-license.service.ts | `orderMachines: 10` beside it (LM3). Lease 1779 changes the same call: its line 194 `maxActivations: EVAL_MAX_ACTIVATIONS,` needs `orderMachines: EVAL_MAX_ACTIVATIONS,` after it |
| Approved request for more machines, limit-request.service.ts | Raises `orderMachines`, no license any more (LM3) |
| Monthly statement of the free plans, value-statement.service.ts and emails.json | Reads the machines covered (LM3) |
| Free Professional, eligibility.service.ts | 3 or 1 in `max_activations`, read as machines by the shared rule |
| Certificate of an own server, delegation-cert.service.ts and onprem-subscription.service.ts; the signer's check; the preview certificate | LM10 |
| Grant for a partner's quote, private/account/src/services/partner-grant.helpers.ts:159 | Means licenses, confirmed by partners, so times 5 is right. They rename it in lease 1779, with the error texts and the admin form of the grant |
| Commission of a partner, the referral accrual service, line 2164 as it stands in lease 1779 | Means licenses too; renamed there |
| Admin forms for a subscription | Label "licenses", new fields for the agreed numbers (LM8). The grant form's field belongs to partners |
| `/test/ensure-subscription` | Takes `orderMachines` and `orderNewMachines` for tests (LM3) |

### Remove, undo, choose

- Routes for remove, undo, choose and label, for an owner or admin, in the portal and with a personal token. An agent is refused.
- **Giving back an own new machine** (decided by the lead on 2026-12-23): in the first 7 days whoever added the machine may remove it and undo that, without the role and without a mail. The record therefore keeps who added it: the person, and the token. A person matches by person, a build job or an agent only by the very token that added the machine. From the end of the 7 days the strict rule holds.
- `rdc machine remove`, `machine deprovision`, `cluster destroy` and `cluster scale` down call it. They use the machine code stored in the encrypted settings, so the machine need not answer. After a reinstall the earlier code is kept beside the new one.
- `rdc plan machines` lists them, with `remove`, `undo` and `extra` for one machine.
- The first removal of a day sends its mail at once, the rest of the following 24 hours come in one mail.

### Own account server

The certificate's `maxMachines` becomes the number of machines covered, and one field is added for the order's number of new machines. The own server runs the same code with its own records. Every notice is also a line in its portal and in the CLI, because such a server may have neither internet nor mail.

## Texts

Exact product texts in English. They address the customer, so `your` occurs in them. Each one goes through the 13 languages.

- T1, too many new machines: `You already have {n} new machines, the most your plan allows at once. Remove one, or wait until {date}, when the oldest turns 7 days old. More are possible with an order: {url}. Restoring your own data works here all the same. Nothing was created.`
- T2, extra machine: `{name} is over your plan: you run {n} machines and your plan covers {m}. New work waits here. Remove a machine, choose another one as the extra one, or add a license: {url}. Everything that runs keeps running.`
- T3, after 30 days: `New work waits on all machines since {date}: you run {n} machines and your plan covers {m}. Remove a machine or add a license: {url}. Everything that runs keeps running, and restoring your own data works.`
- T4, removed machine: `{name} was removed on {date}. An owner or admin can undo this until {undo}. Otherwise it can be added again from {return}.`
- T5, removal dialog: `Remove {name}? Its place is free at once. What runs on it keeps running. If it is still in use on {return}, it comes back by itself and counts again. You can undo this for 24 hours.`
- T6, notice of day 5: `{name} turns 7 days old on {date} and then counts. You will run {n} machines and your plan covers {m}. Nothing that runs will stop. Remove a machine, or add a license: {url}`
- T7, notice of day 0: `You run {n} machines and your plan covers {m}. {names} count as extra. Everything that runs keeps running. New work waits on the extra machines, and from {date} on all your machines. Remove a machine, choose another one, or add a license: {url}. If you think the count is wrong, say so here: {dispute}. A person checks it, and until you have our answer nothing waits and the date does not come nearer.`
- T8, notices of day 7 and 23: `From {date} new work waits on all your machines.` followed by the numbers and the ways out of T7.
- T9, portal, per machine: `New until {date}` / `Covered` / `Over your plan since {date}` / `Removed on {date}, back possible from {return}` / `Not in use since {date}`; heading line `{used} of {covered} machines, {new} new`.
- T10, mail after a removal: `{user} removed {name} at {time} UTC. What runs on it keeps running. Undo until {undo}: {url}`
- T11, first machine setup: `This machine will contact {server} to get and renew licenses. It sends a machine code, its number of CPUs and app IDs, about every 30 days, or every 7 days for copies. Running apps do not need this contact. Details: {url}. Continue? [y/N]`

## Test cases

The source counts 58 cases and lists 59 (11 S, 33 B, 3 O, 6 C, 6 F); all 59 are here. "Changed" marks an expected result that the legal file moved. N1 to N62 were missing.

Tests: judge = machine-rule.test.ts (pure, boundary to the second); server = license-machines.test.ts; notice = machine-notices.test.ts; onprem = onprem-machines.test.ts; cli = license-machines.test.ts of the CLI; cluster = cluster-machines.test.ts; renet = Go tests of pkg/license and cmd/renet; portal = machine-list.test.tsx; drill = VM fleet; fork-to = phase 6, planned only. Each test carries the number of its case in its name, and a test counts that no number is missing.

### Stories

| # | Case | Expected | Test |
|---|---|---|---|
| S1 | Free account, one machine | Works; no notice ever | judge, server |
| S2 | Free account, app moved to a second machine | Works; both covered | server |
| S3 | Free account, third machine for a test | Free for 7 days; on day 8 it is the extra machine, and the owner was told on day 5 (N9) (changed) | judge, notice |
| S4 | 1 license, 5 permanent machines, all working at once | All work | judge, server |
| S5 | 1 license, 5 permanent, a sixth for 3 hours, then deprovisioned | Works; never counted; gone from the list at once | server, cli |
| S6 | 2 licenses, 8 machines, three people working at once | Nothing refused | server |
| S7 | Ten test machines in a month, one after another | All free | server |
| S8 | CI: 200 machines in a month, at most 5 at once | All free | server |
| S9 | AI agent forks to a new machine with `--delete-after 3h` | Works; copy deleted after 3 hours; machine leaves the count | fork-to |
| S10 | Machine burned; restore on a new machine | Works at once; removing the dead machine frees its place | server, drill |
| S11 | Test machine deleted at the provider, never removed | Free 7 days; leaves the count when its fork licenses run out on day 7 | judge, server |

### Boundaries

| # | Case | Expected | Test |
|---|---|---|---|
| B1 | Exactly 5 machines older than 7 days, 1 license | All covered | judge |
| B2 | A sixth machine reaches 7 days minus one second | Still new, free | judge |
| B3 | The same machine at 7 days exactly | Counts; marked extra; notice sent once | judge, notice |
| B4 | New work on the extra machine | Refused with the `over your plan` text; nothing created | server, cli |
| B5 | Renewal and backup on the extra machine | Pass | server, renet |
| B6 | Over the limit for 30 days minus one second, new work on a covered machine | Works | judge, server |
| B7 | Over the limit for 30 days, new work on a covered machine | Refused with the "all machines" text | server, cli |
| B8 | Day 30 passed, restore of own data to replace an app | Works | server, cli |
| B9 | Day 30 passed, test restore | Refused | server |
| B10 | A license is added or a machine removed while over the limit | New work works at once everywhere | server |
| B11 | 1 license, 5 new machines exist, a sixth new one | New work refused with the "new machines" text and the date; restoring own data passes (N5) (changed) | server, cli |
| B12 | 39 Business licenses, 100 new machines exist, one more | Refused | judge, server |
| B13 | Enterprise with an order number of 300 new machines | 300 allowed | judge, onprem |
| B14 | Two new machines ask for the last free place in the same moment | Exactly one passes | server |
| B15 | Two machines turn 8 days old in the same moment with one place left | The one licensed first is covered, the other is extra | judge |
| B16 | Machine removed, place taken by another, removed machine asks for a renewal on day 3 | Renewed, and due again on its return day (day 7 after the removal) at the latest. It stays removed and uncounted until then; new work waits with "removed on". Still in use on day 7, it renews, is back and counts; switched off by then, it stays removed. A restore onto it works, of the very app whose license it holds too (lead, 2026-12-23: only new work waits; replaces "refused") (N7, N12, N13) (changed) | server, renet |
| B17 | Removed machine asks on day 7 | Added again by the renewal itself; counts at once, not new; the owner gets a mail (changed) | server |
| B18 | Removed machine was the only machine | Subscription stays active; other machines' backups unaffected | server |
| B19 | Removal with a token of another team | Refused | server |
| B20 | `deprovision --force` after a failed destroy; the machine still runs | Removed; its apps run; no new work and no renewal for 7 days, then as B17 (changed) | cli, server |
| B21 | Machine that does not answer is removed by name | Works from the identity kept in the settings | cli |
| B22 | Month changes, year changes, daylight saving | No effect; nothing is counted per calendar month | judge |
| B23 | Machine clock set back by a week | No effect; the server's clock decides | server |
| B24 | System reinstalled on the same hardware | New machine, free 7 days; the old identity stays until removed or its licenses run out | server |
| B25 | Hardware moved by the provider | Same machine for 40 days; no new 7 days | server |
| B26 | Two servers cloned with the same identity | Count as one machine; both run. Known limit, stated in the docs | server |
| B27 | System id changed every week to look new | Free each time, but never more new machines at once than the plan covers | server |
| B28 | A machine with only a pushed copy that was never started | Not counted | cli |
| B29 | Fork on a machine already covered | No change in the count | server |
| B30 | A fork-only machine, forks renewed every 7 days for a month | Counts from day 8 | server |
| B31 | Plan ends, account falls to Free with 6 machines | 4 are extra from that day; the 30 days start; nothing that runs stops | server, notice |
| B32 | Free Professional while provisional, second machine | Free for 7 days as the one new machine; extra from day 8 until the full 3 are granted | judge, server |
| B33 | Free license without an account | Unchanged; no count | server |

### Own account server

| # | Case | Expected | Test |
|---|---|---|---|
| O1 | On-premise server, certificate for 10 machines, 10 covered and 10 new | All work, with no connection to Rediacc | onprem |
| O2 | On-premise, eleventh machine turns 8 days old | The one rule, enforced by the on-premise server | onprem |
| O3 | Certificate has run out | "Machines accept no new or renewed licenses from this server. Running applications continue." | onprem |

### Clusters

| # | Case | Expected | Test |
|---|---|---|---|
| C1 | Cluster built, nodes joined, no app placed | Nothing counted | cluster |
| C2 | First app placed on a node | That node counts, new for 7 days | cluster |
| C3 | Cluster scaled up by 3 nodes for two days, then down | Free; scale-down removes them | cluster |
| C4 | Cluster destroyed | All its nodes removed; places free at once | cluster |
| C5 | Cluster fork or rehearsal on existing nodes | No new machine | cluster |
| C6 | Node pool larger than the plan covers, after 7 days | The one rule; the cluster keeps running | cluster, judge |

### Fork to another machine (phase 6)

| # | Case | Expected | Test |
|---|---|---|---|
| F1 | `fork --to` an existing machine | Sealed test copy runs there | fork-to |
| F2 | `fork --to new --provision linode` | Machine created, copy runs, machine is new | fork-to |
| F3 | `--delete-after 3h`, customer's computer off | Copy and keys deleted, machine shut down, mail sent, machine leaves the count | fork-to |
| F4 | `rdc` runs the next day | The cloud server is deleted | fork-to |
| F5 | Agent without `--delete-after`, or above the ceiling | Refused | fork-to |
| F6 | Test copy tries to reach the outside | Blocked | fork-to |

### Added

| # | Case | Expected | Test |
|---|---|---|---|
| N1 | A renet of 4.0.0 or 4.0.1 renews on an extra machine, and again on day 31 | Passes; the machine tool needs no update | server, renet |
| N2 | A machine comes back after 5 weeks switched off: its copy license ended, its original is due | Apps start without contact; both renew; it counts again in its old order, with no new free days | server, renet |
| N3 | The same after its record was deleted (13 months) | Renews; counts at once, not new | server |
| N4 | Autostart and restart on every machine of an account past day 30, with no contact to any server | All apps start | renet, drill |
| N5 | Own data is restored to a machine that would be the sixth new one | Works (the legal file wins over the cap) | server, cli |
| N6 | Own data is restored to an extra machine, before and after day 30 | Works | server |
| N7 | Own data is restored to a machine removed 3 days ago | Works; the machine stays removed until day 7 | server |
| N8 | A backup is downloaded, listed, or restored from after day 30 | Works | server |
| N9 | A new machine will be extra when its 7 days end | One notice on day 5; none when a place is free or the machine is gone by then | notice |
| N10 | The customer chooses another machine as the extra one; then chooses more than the excess | The chosen one waits, the newest is covered; of several chosen, those added last wait | judge, portal |
| N11 | A member, or an agent, chooses an extra machine, or removes a machine older than 7 days | Refused; the text names who may | server, cli |
| N12 | A removed machine writes a hosted backup on day 3 | Passes on its valid license | server |
| N13 | A removed machine that still runs asks for a hosted backup on day 8 | Passes and brings the machine back; it counts, and the owner gets a mail | server |
| N14 | Undo after 23 h 59 min 59 s, and after 24 h | Back with its old order; refused with the date it can return | server |
| N15 | Undo after another machine took the place | Back; the account is over by one, the newest is extra | server |
| N16 | Support adds a removed machine again on day 2 | Works; recorded with the name of the person | server |
| N17 | The same machine is removed twice, or two people remove it at once | One removal, one date, one mail | server |
| N18 | The notices run twice in an hour, or not at all for two days | Each of day 0, 7 and 23 is sent once; a missed one is sent late with the right date | notice |
| N19 | Back within the plan on day 10, over it again on day 20 | No further mails of the first period; a new 30 days start on day 20 | notice |
| N20 | A due renewal comes a few hours late on the machine that makes the account exceed | For those hours it does not count and nothing waits; afterwards the 30 days go on, no new start | judge, server |
| N21 | The customer disputes the count, a person answers 30 days later | New work goes on in between, on the extra machine too; the days that were left go on afterwards | server, notice |
| N22 | The second license request of a create arrives after day 30 began | Passes; that machine holds the license already | server |
| N23 | A move to another machine with the cap reached | Refused before the first byte is copied | cli |
| N24 | Licenses go from 3 to 1 with 12 machines | 7 are extra from that moment; day 0 mail | server, notice |
| N25 | An order number for machines is lowered below the machines in use | As N24 | server |
| N26 | The full 3 machines of free Professional are granted while a second one is extra | It is covered at once | server |
| N27 | One machine is licensed under two subscriptions | Counts in each, independently | server |
| N28 | A counted machine is refused new work, then the customer adds a license in the portal | The same command passes at once, without a wait | server |
| N29 | 100 machines, 95 removed, all still running | New work returns on 5; from day 7 every one that renews or backs up returns and counts | server |
| N30 | A machine record is older than 13 months without activity | Record, monthly setup rows and the machine code in the license chain are gone; the chain still verifies | server |
| N31 | A machine asks for a license | No IP address and no workstation ID in any record or event, also when a CLI of 4.0.1 sends the ID | server, cli |
| N32 | First `rdc machine setup` in a terminal, with "no", and without a terminal | Asked once and stored; "no" changes nothing on the machine; without a terminal refused, naming the flag | cli |
| N33 | Own account server without internet and without a mail server | Every notice stands in its portal and in the CLI output; nothing depends on Rediacc | onprem |
| N34 | The certificate is renewed with fewer machines | The one rule starts on the own server that day | onprem |
| N35 | An ended certificate exists and a new key asks for one | Issued (today 409) | onprem |
| N36 | `repo create` served by an on-premise executor for a caller who may | Licensed in the name of the caller (today refused) | onprem, cli |
| N37 | The same for a caller who may not | Refused with the caller's own reason | onprem |
| N38 | Push to the customer's own machine with an ended license | Works | renet |
| N39 | A cluster is scaled down while a node does not answer | The node is removed by its stored identity | cluster |
| N40 | A deprovision fails without `--force` | The machine stays counted and in the settings | cli |
| N41 | A member destroys a machine older than 7 days | The server at the provider is destroyed; the text says that an owner or admin must still remove it from the count | cli |
| N42 | A portal without the opened settings | Machines are listed by the customer's own label, else by a short code, with the reason | portal |
| N43 | A member gives back the machine they added 3 hours ago, then undoes it | Place free at once, no mail; the undo works for them within 24 hours | server, cli |
| N44 | A member gives back a new machine that somebody else added | Refused; the text names who may | server, cli |
| N45 | A member gives back their own machine on day 8, one second after its 7 days | Refused; an owner or admin removes it, with warning and mail | server |
| N46 | A build job with a token destroys the machine it added, and one added by another token | The first is given back without a mail; the second is refused | server, cli |
| N47 | An AI agent gives back the new machine it added, one a person added, and one older than 7 days | The first works; the other two are refused | server, cli |
| N48 | A removal and a new license for the same machine at the same moment | Either order gives one consistent state; never a license on a removed machine that also freed a place | server |
| N49 | The button "This count is wrong" is pressed by an owner; by a member | Counts from that second; refused | server, portal |
| N50 | It is pressed again while a dispute is open, then after the answer | Refused with the date of the open one; a new one is accepted | server, portal |
| N51 | An email of day 28 is entered by support on day 31 | New work passes at once; after the answer two days are left | server |
| N52 | A person answers a dispute | The days that were left go on; the answer is kept with the name | server |
| N53 | The first mail cannot be sent | The 30 days do not start; tried again every hour; the extra machines wait all the same | server, notice |
| N54 | The reminder cannot be sent, then goes out on day 35 | Day 30 does not come; the last day is day 42 | server, notice |
| N55 | After day 30 an app moves from an extra machine onto a covered one | Works; afterwards the extra machine can be removed | server, cli |
| N56 | After day 30 an app moves onto an extra, a new or an unknown machine | Refused like other new work | judge, server |
| N57 | Own account server without a mail server, over the plan for months | Extra machines wait, all machines never | onprem |
| N58 | A partner's test license has 10 machines, then an eleventh | Ten are covered; the eleventh is free for 7 days, then the extra one | server |
| N59 | An order for 60 machines on 40 licenses | 60 are covered, not 200; 60 new ones at once | server |
| N60 | A certificate with an agreed number of machines, and of new ones | The own server covers exactly that number, and allows that many new ones | onprem |
| N61 | Support approves a request for 2 more machines | The account covers 2 more; no other limit rises | server |
| N62 | A dispute opens before the first mail | No mail goes out while it is open; the first one follows the answer | notice |

### Each rule broken once

After green, each of these is changed in the product code alone, and the named test must turn red: 5 to 6 per license; 7 days to 7 days and 1 second; "at least" to "more than" at day 7 and at day 30; the cap of 100 removed; the plan's own cap removed; order by newest first; the customer's choice ignored; the extra day after a renewal removed; a renewal refused while over; a restore treated as new work; any record gives the right to new work; removal sets `inactive`; return before day 7; undo after 24 hours; removal open to members; giving back open to others than the one who added it; giving back still open on day 8; team check removed; a notice sent twice; a dispute ignored, or counted from the day support enters it; the clock started without a mail, or without the reminder; a move refused, or allowed anywhere; the end after 13 months removed; the workstation ID stored.

## Order with the neighbours

- Main's writers own session.go, backup-storage.service.ts, backup-replicate.service.ts, org.service.ts and app.ts. This plan changes none of them. `app.ts` hands two mail senders to subscription.service.ts: the over-limit one keeps its method, the soft-landing one stays as an empty method until main is done, and then they go (LM9).
- Lease 1779 joins on top. In Subscription.tsx and SubscriptionDetail.tsx only the line that places the machine component changes.
- **Old constants go last.** The website (12 files) and `packages/shared/src/legal/__tests__/legal.test.ts` read them. That test compares Terms 6.4 and 6.5 with the numbers 5, 3 and 5 hours. The order without a red test in between:
  1. LM1 adds the new constants and leaves the old ones. The Terms and their test stay as they are and stay green.
  2. LM2 to LM8, LM10 and LM11 stop using the old constants. Nothing about the Terms is touched.
  3. The page agent switches the website and the docs to the new constants (its patch 18). In the same landing go all boxes that make those texts true: LM1 to LM8, LM10 and LM13.
  4. The partners session writes the new 6.4 and 6.5 and, in the same commit, changes the test block "the figures of Terms 6.4, 6.5" to the new constants and the test of version 2026-12-18 to the new version.
  5. LM9 deletes the old constants, when nothing imports them any more. It lands after step 4, so this one box comes after lease 1779; all others come before it.
- For the partners session: the same test file demands at least 30 days between the publication and the effective date of a material version. Version 2026-12-18 takes effect on 2027-01-17 with the old monthly rule, which the product then no longer has. How the new version replaces it is theirs to settle.

## Boxes

### Phase 1: numbers and the tests that must never fail

Wire: none -- constants and tests

- [x] LM1 [writer] The shared rule, first patch: the constants above beside the old ones, exported for the page agent, and the one judgement function, tested to the second. The plan table gets machines and new machines per plan.
  Owns: packages/shared/src/subscription/constants.ts, packages/shared/src/subscription/machine-rule.ts, packages/shared/src/subscription/__tests__/machine-rule.test.ts, packages/shared/src/subscription/index.ts, packages/shared/src/subscription/plan-limit-table.ts, packages/shared/src/subscription/__tests__/plan-limit-table.test.ts.
  Tests: every case marked "judge", with one second before and after each boundary; a year change and a daylight saving change. RED-FIRST: the module does not exist; the breaks above are run one by one.
  Accept: `cd packages/shared && npx vitest run src/subscription/__tests__/machine-rule.test.ts src/subscription/__tests__/plan-limit-table.test.ts` rc 0.
    (ticked) 2026-12-24T06:31:04Z by d778be9d: landed commit:3b3ec1094c; vitest machine-rule.test.ts plan-limit-table.test.ts rc=0
- [x] LM2 [writer] The invariant tests before any change of the server: what runs, renewals, backups and restores never stop. The requests are the exact bodies that renet 4.0.0 and 4.0.1 send, taken from those versions, and the answers are read by the parser of those versions.
  Owns: private/account/tests/integration/never-stops.test.ts, private/renet/pkg/license/never_stops_test.go.
  Tests: N1, N2, N3, N4, N6, N8, N12, B5, B8. RED-FIRST: B5 on a free plan, B8 and N2 fail on today's code.
  Accept: the red log of the old code recorded here; green is owed by LM3 and LM5.
  Red log of the old code, 2026-12-23T14:06Z, 3 failed and 6 passed of 9:
  - "B5 N1: every machine of a Free account with 5 machines renews, over the plan for 60 days": day 31, machine 2, original: RENEWAL_OVER_MACHINE_LIMIT, expected 403 to be 200.
  - "N2: a machine switched off for 5 weeks renews its ended copy and its due original": after 5 weeks, machine 1, original: RENEWAL_OVER_MACHINE_LIMIT, expected 403 to be 200.
  - "N5: own data is restored to a machine never seen before, whatever the numbers say": Machine limit (1) reached.
  (corrected 2026-12-24) B5, N2 and N5 were red; B8 passed on the old code already, so the step's guess of B5, B8 and N2 was wrong in one name.
    (ticked) 2026-12-24T10:05:05Z by d778be9d: landed commit:78d215d516; red log recorded under the step; never-stops.test.ts and never_stops_test.go green in the runs of LM3 and LM5; the account commits its gitlink carries

### Phase 2: the account server

Wire: none -- the Worker deploy ships it with its migration

- [x] LM3 [writer] Records and gate: the migration, new work against refresh and restore, the four refusals, remove, undo, choose, label, disputes, return after 7 days, the way back through support, and the deletion of the old gates, codes and the old activation route.
  Owns: private/account/src/services/subscription.service.ts, private/account/src/services/licensed-machines.ts, private/account/src/routes/machine-actions.ts, private/account/src/routes/subscriptions.ts, private/account/src/services/monthly-machines.ts, private/account/src/services/effective-limits.ts, private/account/src/services/billing.service.ts, private/account/src/services/eligibility.service.ts, private/account/src/pricing/plan-resolver.ts, private/account/src/services/root.service.ts, private/account/src/services/value-statement.service.ts, private/account/src/services/funnel.service.ts, private/account/src/services/abuse/eligibility-tier.ts, private/account/src/services/abuse/linkage.service.ts, private/account/src/routes/license.ts, private/account/src/routes/portal.ts, private/account/src/routes/root.ts, private/account/src/routes/test.ts, private/account/src/dto/license.dto.ts, private/account/src/dto/subscription.dto.ts, private/account/src/types/subscription.ts, private/account/src/errors.ts, private/account/src/db/schema.ts, private/account/drizzle/**, private/account/tests/integration/license-machines.test.ts, private/account/tests/integration/machine-limits.test.ts, private/account/tests/integration/monthly-machines-order-form.test.ts, private/account/tests/integration/license-renew.test.ts, private/account/tests/integration/license.test.ts, private/account/tests/unit/effective-limits.test.ts, packages/shared/src/subscription/repo-license.ts, packages/shared/src/subscription/types.ts, .ci/config/destructive-migrations-baseline.json.
  Depends on: LM1, LM2.
  Tests: every case marked "server". RED-FIRST: S4 with six machines at once on two licenses, S10, B4 after a forced renewal, B18. Existing tests of the deleted rules are deleted, not bent.
  Accept: `cd private/account && npx vitest run tests/integration/license-machines.test.ts tests/integration/never-stops.test.ts tests/integration/license-renew.test.ts tests/integration/license.test.ts tests/unit/effective-limits.test.ts && npm run typecheck` rc 0.
    (ticked) 2026-12-24T10:05:12Z by d778be9d: landed commit:78d215d516; vitest five files rc=0 156 passed, typecheck rc=0; the account commits its gitlink carries
- [x] LM13 [writer] Lands with the texts of the page agent (patch 18): plan-resolver.ts and the quote texts with the dimensions `licences` and `machines`, no `monthlyMachines`; the rule registry, its number tests and its gate on the new sentences.
  Owns: private/account/web/src/lib/page-docs.ts, packages/shared/src/subscription/rule-registry.ts, packages/shared/src/subscription/rule-registry-statements.ts, packages/shared/src/subscription/rule-number-words.ts, packages/shared/src/subscription/license-rule-values.ts, packages/shared/src/subscription/license-rule-values.generated.json, packages/shared/src/subscription/__tests__/prose-numbers.test.ts, scripts/gates/check-rule-registry.ts, private/account/src/pricing/plan-resolver.ts, private/account/src/pricing/quote-text.ts, private/account/src/routes/pricing-public.ts, private/account/tests/pricing/plan-resolver.test.ts, packages/www/src/components/pricing/quote-reasons.ts, packages/shared/src/subscription/rule-registry.ts, packages/shared/src/subscription/rule-registry-statements.ts, packages/shared/src/subscription/__tests__/prose-numbers.test.ts, scripts/gates/check-rule-registry.ts.
  Depends on: LM3, LM4, LM6, LM8.
  Tests: the pricing tests that compare the page with the resolver; the gate's planted controls. RED-FIRST: the comparison fails on patch 18 alone.
  Accept: `cd private/account && npx vitest run tests/pricing/ tests/integration/pricing-public.test.ts` and `cd packages/shared && npx vitest run src/subscription/__tests__/` and `npm run check:ci-rule-registry` and `npm run check:ci-pricing-consistency` rc 0.
  (corrected 2026-12-24, the npm name of the pricing check went in November, the check itself is still there) Accept: `cd private/account && npx vitest run tests/pricing/ tests/integration/pricing-public.test.ts` and `cd packages/shared && npx vitest run src/subscription/__tests__/` and `npm run check:ci-rule-registry` and `npx tsx scripts/gates/check-pricing-consistency.ts` rc 0.
    (ticked) 2026-12-25T10:22:52Z by d778be9d: landed commit:78d215d516; check:ci-account-server, check:test-shared, check:ci-rule-registry and check:ci-pricing-consistency rc=0 in the full run over 2700fb48f7 (2026-12-25)
- [x] LM4 [writer] Notices, mails and the end of records: day 5, 0, 7 and 23, removal and return, each once; the clock starts with a mail that was really sent; 13 months; no IP address.
  Owns: private/account/src/services/machine-notices.service.ts, private/account/src/services/retention-sweep.service.ts, private/account/src/services/abuse/mailers.ts, private/account/src/email/templates/machines.ts, private/account/src/email/templates/abuse.ts, private/account/src/services/email.service.ts, private/account/src/services/event-log.service.ts, private/account/src/i18n/locales/**, private/account/src/entry/cloudflare.ts, private/account/src/entry/node.ts, private/account/scripts/email-preview.ts, private/account/tests/integration/machine-notices.test.ts, private/account/tests/unit/email-snapshots.test.ts.
  Depends on: LM3.
  Tests: every case marked "notice", N30, N31. RED-FIRST: N18 with two runs in one hour; N30 finds a machine code of 14 months ago today.
  Accept: `cd private/account && npx vitest run tests/integration/machine-notices.test.ts tests/unit/email-snapshots.test.ts && npm run typecheck` rc 0.
    (ticked) 2026-12-24T10:05:18Z by d778be9d: landed commit:78d215d516; vitest machine-notices and email-snapshots rc=0 227 passed, typecheck rc=0; the account commits its gitlink carries

### Phase 3: machine tool and CLI

Wire: none -- the releases ship it

- [x] LM5 [writer] renet: a push goes on with an ended license, the removed and over-plan answers get their texts, the license no longer carries workstation ID and email address.
  Owns: private/renet/pkg/license/**, private/renet/cmd/renet/backup_license.go, private/renet/cmd/renet/repository_limits.go, private/renet/pkg/i18n/locales/**, packages/shared/src/renet-contract/data/**, .ci/rediacc_ci/private/license_e2e.py, private/renet/tests/system/subscription_e2e_test.go, private/renet/tests/conftest.py.
  Depends on: LM3.
  Tests: every case marked "renet". RED-FIRST: N38 is refused today.
  Accept: `cd private/renet && go test ./pkg/license/ ./cmd/renet/ -run 'License|Renew|Push'` and `npm run check:ci-renet-types` and `npm run check:ci-renet-tiers` rc 0.
    (ticked) 2026-12-24T10:03:20Z by d778be9d: landed commit:78d215d516; go test license and cmd/renet rc=0, check:ci-renet-types rc=0, check:ci-renet-tiers rc=0, repeated by the lead at 97bfb126a0; renet 6f7766d9 e135fb28 a174ebbd
- [x] LM6 [writer] CLI: the texts T1 to T5, `purpose` on every request, remove, undo and extra, the stored machine code, deprovision and clusters, the check before a move copies its first byte. The old check for free slots goes.
  Owns: packages/cli/src/services/account/**, packages/cli/src/services/executor/license-recovery.ts, packages/cli/src/services/executor/repo-license-context.ts, packages/cli/src/services/repo-migrate-license.ts, packages/cli/src/services/tofu/provision.ts, packages/cli/src/services/cluster/**, packages/cli/src/commands/machine/**, packages/cli/src/commands/subscription*.ts, packages/cli/src/commands/doctor-subscription.ts, packages/cli/src/commands/backup-restore-license.ts, packages/cli/src/services/__tests__/license-machines.test.ts, packages/cli/src/services/cluster/__tests__/cluster-machines.test.ts, packages/cli/src/i18n/locales/**, packages/shared/src/config-schema/state-schema.ts, packages/shared/src/cli-contract/**, packages/shared/src/mcp/**, packages/ai-knowledge/**, packages/cli/src/commands/plan-machines.ts, packages/cli/src/commands/subscription.ts, packages/cli/src/commands/auth.ts, packages/cli/src/commands/repo-migrate.ts, packages/cli/src/commands/backup.ts, packages/cli/src/commands/backup-restore-test.ts, packages/cli/src/services/jobs/steps-support.ts, packages/cli/src/services/executor/proxy-client.ts, packages/cli/src/services/serve/**, packages/cli/src/config/**, private/account/src/routes/machine-actions.ts, private/account/src/services/licensed-machines.ts, private/account/src/services/subscription.service.ts, private/account/src/types/subscription.ts, .ci/rediacc_ci/drills/license.py, .ci/rediacc_ci/tests/test_drills_backup_license.py, packages/e2e-tests/tests/kube/24-cluster-licensing.test.ts, packages/www/src/content/docs/*/cli-application.md, packages/ai-knowledge/generated/**, .claude/skills/rdc/reference.md.
  Depends on: LM3.
  Tests: every case marked "cli" or "cluster". RED-FIRST: B21, C4, N39 free nothing today; N23 is refused only after the copy.
  Accept: `cd packages/cli && npx vitest run src/services/__tests__/license-machines.test.ts src/services/cluster/__tests__/cluster-machines.test.ts src/commands/mcp src/config` and `npm run check:ci-cli-contract` and `npm run check:ci-i18n-completeness` rc 0.
  (corrected 2026-12-24, the old line named two files that do not exist, and vitest skips a missing file without a word) Accept: `cd packages/cli && npx vitest run src/commands/__tests__/plan-machines.test.ts src/commands/__tests__/repo-backup-datastore.test.ts src/services/account/__tests__/license-machine-limits.test.ts src/services/account/__tests__/machine-codes.test.ts src/services/account/__tests__/restored-copy.test.ts src/services/__tests__/repo-migrate-license.test.ts src/services/executor/__tests__/license-pushed-copy.test.ts src/services/tofu/__tests__/deprovision-activation.test.ts src/services/cluster/__tests__/cluster-cleanup.test.ts src/services/cluster/__tests__/cluster-membership.test.ts src/services/cluster/__tests__/cluster-kube.test.ts src/commands/mcp src/config` and `npm run check:ci-cli-contract` and `npm run check:ci-i18n-completeness` rc 0.
    (ticked) 2026-12-25T10:22:48Z by d778be9d: landed commit:86199726cf and commit:40476d42d7; check:test-cli, check:ci-cli-contract and check:ci-i18n-completeness rc=0 in the full run over 2700fb48f7 (2026-12-25)
- [x] LM7 [writer] What leaves the workstation: its ID is no longer read or sent, and the first machine setup shows T11 and stores the answer in the settings.
    (corrected 2026-12-25, lead d778be9d) The ID is no longer read or sent for a license. It is still read in one place, packages/cli/src/adapters/remote-token-storage.ts:28, to tell a copied configuration from an enrolled one; it is hashed there and not sent.
  Owns: packages/cli/src/commands/machine/provision.ts, packages/cli/src/commands/cluster/**, packages/cli/src/commands/repo-backup.ts, packages/cli/src/commands/__tests__/license-contact-first-machine.test.ts, .ci/rediacc_ci/ops/linode_cluster_validation.py, packages/cli/src/services/account/client-machine-id.ts, packages/cli/src/commands/machine/register.ts, packages/cli/src/commands/__tests__/license-contact-notice.test.ts, private/account/src/services/free-license.service.ts, private/account/src/services/terms.service.ts, packages/cli/src/i18n/locales/**, packages/cli/src/services/account/license-contact.ts, packages/cli/src/services/feedback/send.ts, packages/cli/src/services/server/install.ts, packages/cli/src/services/preview/deps.ts, private/account/src/services/abuse/**, private/account/src/services/billing.service.ts, private/account/src/db/schema.ts, private/account/drizzle/0237_licensed_machines.sql, private/account/web/src/i18n/locales/**, private/account/web/src/api/**, .ci/tutorials/**, .ci/rediacc_ci/drills/**, .ci/rediacc_ci/private/**, .ci/rediacc_ci/dev/proof_cycle.py.
  Depends on: LM6.
  The notice comes once per configuration at whichever command first sets up a machine: `machine setup`, `machine provision`, `cluster create`, or a push or move with `--provision` (lead, 2026-12-23). The hosted executor and our own scripts pass `--yes` and are never asked.
  Tests: N31, N32; the feedback report too carries no ID. RED-FIRST: the raw ID is in the request body today.
  Accept: `cd packages/cli && npx vitest run src/commands/__tests__/license-contact-notice.test.ts src/services/account/__tests__/` rc 0.
    (ticked) 2026-12-25T10:23:08Z by d778be9d: landed commit:78d215d516; check:test-cli rc=0 in the full run over 2700fb48f7 (2026-12-25)

### Phase 4: the portal

Wire: none -- the web build ships it

- [x] LM8 [writer] One component "Machines" with its own keys under `machines.*`: names from the opened settings, else label, else code; the states of T9; remove, undo, choose, label; the button "This count is wrong"; the numbers in the strip and in the admin page, where support enters an email's dispute, answers it and returns a machine early.
  Owns: private/account/web/src/lib/guid-names.ts, private/account/web/src/i18n/locales/*/admin.json, private/account/e2e/tests/04-machines/04-01-machines.test.ts, private/account/web/src/components/machines/**, private/account/web/src/pages/MachineSlots.tsx, private/account/web/src/pages/Machines.tsx, private/account/web/src/components/MachineLimits.tsx, private/account/web/src/components/inventory/UsageStrip.tsx, private/account/web/src/pages/UsageOverview.tsx, private/account/web/src/api/types.ts, private/account/web/src/api/endpoints.ts, private/account/web/src/i18n/locales/*/machines.json, private/account/web/src/i18n/locales/*/dashboard.json, private/account/web/src/i18n/locales/.translation-hashes.json.
  Depends on: LM3.
  Tests: every case marked "portal"; a member sees no buttons; keyboard and screen reader names of the dialog. RED-FIRST: no removal exists in the portal today.
  Accept: `cd private/account/web && npx vitest run src/components/machines/ && cd .. && npm run typecheck:web` and `npm run check:ci-i18n-account-key-usage` rc 0.
  (corrected 2026-12-24, the old line ran ten tests about the identity check and none about the machines of the plan) Accept: `cd private/account/web && npx vitest run src/components/machines/ src/pages/__tests__/machine-list.test.tsx src/pages/admin/__tests__/machine-support.test.tsx src/components/inventory/__tests__/usage-strip.test.tsx src/pages/__tests__/usage-overview.test.tsx && cd .. && npm run typecheck:web` and `npm run check:ci-i18n-account-key-usage` rc 0.
    (ticked) 2026-12-24T10:31:44Z by d778be9d: landed commit:3df035e3b120d127d52459005bb0274053dcffaf; vitest 45 passed rc=0; typecheck:web rc=0; check:ci-i18n-account-key-usage rc=0

### Phase 5: own servers, clean-up, proofs

Wire: none -- certificate, tests and receipts

- [x] LM10 [writer] Own account server: the certificate carries machines covered and new machines at once, the signer checks the same numbers, the row of an own server takes the certificate's number as its agreed number, an ended certificate no longer blocks a new key (finding b), and every notice is visible without mail.
  Owns: .ci/rediacc_ci/enterprise/onboarding.py, .ci/rediacc_ci/tests/test_enterprise_add.py, private/account/src/services/machine-limits.ts, private/account/src/services/delegation-cert.service.ts, private/account/src/services/onprem-subscription.service.ts, private/account/src/services/license-signer.service.ts, private/account/src/services/preview-certifier.service.ts, private/account/src/routes/delegation.ts, private/account/src/routes/on-premise-status.ts, private/account/tests/integration/onprem-machines.test.ts, private/account/tests/integration/delegation-expired.test.ts.
  Depends on: LM4.
  Tests: O1, O2, O3, B13, N33, N34, N35; a renewal of an ended certificate for the SAME key still works. RED-FIRST: N35 answers 409 today.
  Accept: `cd private/account && npx vitest run tests/integration/onprem-machines.test.ts tests/integration/delegation-expired.test.ts tests/integration/delegation-route.test.ts` rc 0.
    (ticked) 2026-12-24T10:05:23Z by d778be9d: landed commit:78d215d516; vitest onprem-machines, delegation-expired, delegation-route rc=0 20 passed; the account commits its gitlink carries
- [x] LM11 [writer] Served commands on an own server act for their caller (finding a): the server mounts the routes for acting for a caller, and the daemon names the caller on license calls as the container does. On an own server a token may name a caller when it holds `proxy:exec` and `audit:write` and an owner or admin made it; the server tells its daemon so in the introspection (`callerRoutes`), and hosted servers stay as they are. Without a caller's token ID it refuses and never falls back to its own token.
  Owns: private/account/src/middleware/executor-on-behalf.ts, private/account/src/routes/proxy.ts, private/account/src/dto/proxy.dto.ts, private/account/tests/integration/on-premise-routes.test.ts, packages/cli/src/services/account/account-client.ts, packages/cli/src/services/account/executor-principal.ts, packages/cli/src/services/serve/auth.ts, packages/cli/src/services/serve/server.ts, packages/cli/src/services/serve/sessions.ts, packages/cli/src/services/serve/mcp-call-dispatch.ts, packages/cli/src/services/serve/unattended-work.ts, packages/www/src/content/docs/*/on-premise.md, packages/www/src/content/docs/*/proxy-and-executor.md, private/account/src/routes/on-premise-index.ts, private/account/src/routes/executor-account.ts, private/account/tests/integration/onprem-act-for-caller.test.ts, packages/cli/src/services/serve/command-dispatch.ts, packages/cli/src/services/serve/__tests__/license-principal.test.ts.
  Depends on: LM3.
  Tests: N36, N37; a caller of another organization is refused; unattended work keeps its own identity. RED-FIRST: N36 is refused today.
  Accept: `cd private/account && npx vitest run tests/integration/onprem-act-for-caller.test.ts` and `cd packages/cli && npx vitest run src/services/serve/__tests__/license-principal.test.ts` rc 0.
    (ticked) 2026-12-24T10:05:28Z by d778be9d: landed commit:78d215d516; vitest account rc=0 10 passed, vitest packages/cli rc=0 9 passed; the account commits its gitlink carries, console 067209ff90
- [ ] LM9 [writer] Nothing of the old rule is left: old constants and what the Terms test needs of them, help texts, comments, the soft-landing lines in app.ts. A test searches the products for the old names and for "5 hours", "slot" and "calendar month" in machine texts.
  Owns: packages/shared/src/subscription/constants.ts, packages/shared/src/subscription/__tests__/old-machine-rule-gone.test.ts, private/account/src/constants.ts.
  Depends on: LM5, LM6, LM7, LM8, LM10, LM11.
  Waits for: the page agent has switched the website, and the partners session has landed Terms 6.4 and 6.5 with their test
  Tests: old-machine-rule-gone.test.ts, which fails for one planted old sentence. RED-FIRST: it finds today's texts.
  Accept: `cd packages/shared && npx vitest run src/subscription/__tests__/ src/legal/__tests__/legal.test.ts` and `npm run check:ci-rule-registry` rc 0.
- [x] LM12 [writer] The proofs no unit test can give. `./run.sh drill license --seed-repo --legs g,h,i` (only when named, only on the ops VMs, everything put back whatever happens): g, a machine loses power and its app is restored on another one although no new machine fits; h, the published `rdc` 4.0.1, checked by its sum, sets the machine up with its own renet, renews on an extra machine past day 30 and restarts its app; i, past day 30, with no server reachable and the machine's clock 45 days ahead, every app restarts, also after a reset. `npm run test:onprem` gets the suite `machines`: the certificate's numbers, new machines at once, over the plan. `ops.machine_dates` moves the dates of ONE named test account (`lmt+<name>@rediacc.io`) on bench, and refuses everything else.
  Owns: .ci/rediacc_ci/drills/license.py, .ci/rediacc_ci/drills/license_machines.py, .ci/rediacc_ci/ops/machine_dates.py, .ci/rediacc_ci/testrun/onprem_suites/machines.py, .ci/rediacc_ci/testrun/onprem_stack.py, .ci/rediacc_ci/testrun/onprem_license.py, .ci/rediacc_ci/testrun/start_account.py, .ci/rediacc_ci/quality/test_file_orphans.py, .ci/rediacc_ci/tests/test_drills_license_machines.py, .ci/rediacc_ci/tests/test_ops_machine_dates.py, .ci/rediacc_ci/tests/test_onprem_suite_machines.py, packages/e2e-tests/tests/kube/24-cluster-licensing.test.ts.
  Depends on: LM5, LM6, LM10.
  Tests: the drill passes its `--selftest` control.
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_drills_license_machines.py .ci/rediacc_ci/tests/test_ops_machine_dates.py .ci/rediacc_ci/tests/test_onprem_suite_machines.py` rc 0.
    (ticked) 2026-12-25T10:23:00Z by d778be9d: landed commit:78d215d516 and commit:687d941754; check:ci-pytest rc=0 in the full run over 2700fb48f7 (2026-12-25)
- [x] LM15 [writer] The command that proves the new server runs everywhere: `served_everywhere --contains <commit> --probe "POST licenses/machines/x/remove"`. Targets: every region of regions.json (one server each for edge and stable since the product-domain rename), every deployable bench, and every company in the control databases that is not removed. For each it reads the version that runs now and looks for the deploy record that names exactly this version; its release must be a commit git knows and contain the given one; then the probe without a token must answer 401, where an old server answers 404. Anything else fails the target. A deploy through the GitHub workflow keeps its record for 3 days only, so such a target fails until it is deployed with `release:local`.
  Owns: .ci/rediacc_ci/deploy/served_everywhere.py, .ci/rediacc_ci/tests/test_deploy_served_everywhere.py.
  Depends on: LM3.
  Tests: one region on an older version, a missing record, a company left out, a server that answers 404, and all in order. RED-FIRST: the command does not exist.
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_deploy_served_everywhere.py` rc 0.
    (ticked) 2026-12-24T10:03:35Z by d778be9d: landed commit:78d215d516; pytest test_deploy_served_everywhere rc=0 30 passed
- [x] LM16 [writer] A license request carries what the server needs and nothing else (lead, 2026-12-23). The name of the cluster is no longer sent, and is cleared from the machines and the event log by migration 0237; its column goes with LM14. The company's name leaves the license. `plan refresh` no longer reads or sends the installed license, which the server stopped reading with LM3. Storage details are signed into the license and no longer kept. A closed list of the fields of each request is a test, so a new field cannot leave unnoticed.
  Owns: packages/cli/src/services/account/license.ts, packages/cli/src/services/account/license-batch.ts, packages/cli/src/services/account/license-machine.ts, packages/cli/src/services/account/__tests__/license-request-fields.test.ts, packages/shared/src/subscription/repo-license.ts, private/account/src/types/subscription.ts, private/account/src/services/billing.service.ts, private/account/tests/integration/license-stores-no-more.test.ts, private/account/drizzle/0237_licensed_machines.sql, private/account/drizzle-held/0237_drop_old_machine_rule.sql, private/renet/cmd/renet/repository_license_scan.go, private/renet/pkg/license/types.go, .ci/scripts/private/license-mint/main.go.
  Depends on: LM3, LM5, LM6.
  Tests: license-request-fields, license-stores-no-more and migration-0237. RED-FIRST: the name of the cluster is in the request body today.
  Accept: `cd packages/cli && npx vitest run src/services/account/__tests__/license-request-fields.test.ts` and `cd private/account && npx vitest run tests/integration/license-stores-no-more.test.ts tests/integration/migration-0237-licensed-machines.test.ts` rc 0.
    (ticked) 2026-12-25T10:22:56Z by d778be9d: landed commit:78d215d516; check:test-cli and check:ci-account-server rc=0 in the full run over 2700fb48f7 (2026-12-25)
- [ ] LM14 [live] **Not started. Only with the operator's own yes at that time.** It drops a table with customers' rows in production, and no rollback brings them back. Before it, the operator gets the number of rows in `monthly_licensed_machines` for eu, us and asia, and the number of values in the three columns that go, and says yes to exactly those. An earlier yes, or the yes to 0237, does not count. It stands behind LM15. The old table and columns are dropped, once the server of the new rule runs everywhere. Proof before the drop: `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.served_everywhere --contains <commit of LM3> --probe "POST licenses/machines/x/remove"` rc 0, with its lines for eu, us and asia (edge and stable), bench, and each company pasted here with the date. Not a judgement: without rc 0 the box stays open, and the release step refuses the migration while it is open. Then the held file gets the next free number and a journal entry newer than the newest, and moves into `drizzle/`. Every region is deployed with `release:local`, which is how we deploy (lead, 2026-12-23): a region deployed through the GitHub workflow does not count, because its record is gone after 3 days, and the command fails it.
  Waits for: a release that contains LM3 deployed everywhere
  Depends on: LM3, LM15.
  Accept: the operator's yes with its date and the row counts it was given for; the pasted lines with rc 0; `npm run check:ci-destructive-migrations` rc 0 with the file in `drizzle/`; a restore bookmark of each database recorded here before the release that carries the drop.

**Own account servers and the drop.** Safe, also for a customer who skips versions. An own server runs one process: it stops, applies every migration it misses in their order, and only then serves with the code of the same release. So no old code ever meets the smaller tables, and a customer who jumps over the version with 0237 gets the added columns first and the drop after, in one start. Two conditions, both tested in migration-0237-licensed-machines.test.ts or by the gate: the drop comes after 0237 in the journal, and its entry is newer, since the migrator skips an entry older than the last one it applied. Going back is the limit: an older version cannot run on the smaller tables. The way back is the fork that `rdc server upgrade` makes before it starts the new version, not a change of version alone. The release note of that version says so.

- [ ] LM-L1 [live] bench: a Free, a free Professional and a paid test account each go over their number; refusals, notices, removal, undo and choice are recorded.
  Needs: bench-deploy
  Depends on: LM4, LM6, LM8, LP-bench.
  Accept: commands, outputs, mails and dates recorded here with the bench version.
- [ ] LM-L2 [live] VM fleet: the drill of LM12.
  (corrected 2026-12-23, d778be9d) Local-route: vm-check -- the drill runs on the local VM fleet and prints its own id
  Needs: verified-vmcheck
  Depends on: LM12.
  Accept: the drill's run id and rc 0 recorded here.
- [ ] LP-bench [live] The plan's bench live proof: the account Worker deployed to bench from the branch serves LM3, LM4 and LM8.
  Accept: live-proof bench account-smoke
  Needs: bench-deploy
  Depends on: LM3, LM4, LM8.
- [x] LP-hostinger [live] Fresh hostinger receipt with the renet of LM5. Everything there keeps running and no data is deleted.
  Accept: live-proof hostinger renet-live machine=hostinger
  Needs: verified-vmcheck
  Depends on: LM5.
    (ticked) 2026-12-24T10:03:23Z by d778be9d: landed commit:78d215d516; live-proof hostinger renet-live rc=0 VERIFIED lp-0e5a3d7f3542, vm first lp-a6db0544c897; all apps as before, nothing deleted

### Order of the live runs

Bench first, the VMs once, in one block, and nothing that waits for a release in between.

1. Bench: the account server and the proxy Worker together, since the proxy's route list belongs to LM6, then LP-bench, then LM-L1 with `ops.machine_dates` between the hourly notices, then `./run.sh enterprise proof add --bench`.
2. Own server: `npm run test:onprem -- --all`, on its container machine, so it needs no VM.
3. VMs, one block: vm:check for the renet of this series, `./run.sh drill license --legs a,b,c,d,e,f`, then `--seed-repo --legs g,h,i`, then the cluster test, and last LP-hostinger with `--target vm`.
4. hostinger: LP-hostinger, which needs the VM row of step 3.
5. After a release everywhere: LM15's command. LM14 after it, only with the operator's own yes at that time, given the row counts of each region. 0237 needs such a yes too, before the release.

### Phase 6: `rdc repo fork --to`, planned only

Wire: none -- the CLI and renet releases ship it

`rdc repo fork <app> --tag <tag> --to <machine> [--provision <provider>] [--delete-after <time>]` makes a sealed test copy on another machine. It starts after this rule and after PLAN-restore-kinds.md have landed; its files are claimed then.

- [ ] LF1 [writer] `repo push --to <new name> --provision` creates the machine before it looks the name up. The fault is read from the code and must be shown red first.
  Depends on: LM6.
  Accept: a test that creates a machine by push, red before.
- [ ] LF2 [writer] `fork --to`, for an existing and for a new machine, as the sealed Test of PLAN-restore-kinds.md (its box RK4). Cases F1, F2, F6.
  Depends on: LF1.
  Waits for: RK4 of PLAN-restore-kinds.md
  Accept: the three cases as tests, red before.
  (corrected ASKED:2026-12-28T14:24Z) The operator asked for one command, so the part for an existing machine is built now, without LF1 and RK4: `rdc repo fork <app> --tag <tag> --to <machine> [--up]` (d953003ae0 and the eight commits before it; `packages/cli/src/commands/repo-fork-elsewhere.ts`). It keeps the GUID of the fork, records the copy as `<app>-<machine>:<tag>`, removes the temporary fork once both machines name the copy, and goes on after a break. Still open in this step: `--provision` for a new machine, and the live proof on two VMs with a domain, without one, and with a break while it sends.
- [ ] LF3 [writer] `--delete-after`: the machine's own timer deletes the copy and its keys, reports the end and shuts the machine down; the next `rdc` run deletes the server at the provider; a mail names a server that still exists. An agent must give the time, at most 24 hours. Cases S9, F3, F4, F5.
  Depends on: LF2.
  Accept: the four cases as tests, red before.

## Open

- Abuse that stays possible: a CLI can call a fork a restore. Each one is recorded, the family must belong to the account, and the monthly number of setups still applies.
- Two servers cloned with one identity count as one machine (B26); the docs say so.
- Not in this plan: pricing page and docs, Terms, exam, partner texts, the page "What Rediacc connects to", and telemetry.
- Deploy order at release: account servers, then renet, then the CLI.
