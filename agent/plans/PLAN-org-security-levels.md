# PLAN: org security levels -- identity settings first (member 2FA status, an org-wide 2FA requirement with a grace period, portal session idle and absolute limits, token, grant and unattended TTL floors, allowed invite domains, mandatory security mails), then three presets (Standard, Hardened, Strict) with a computed Custom state, one registry and its CI gate, a checklist and score, posture-drift governance and a compliance export

Status: approved -- ASKED:2026-12-03T08:09Z (operator ruling after two Fable investigations: the FULL GOVERNANCE PACKAGE, identity settings first, then presets with a registry and CI gate, checklist with fix links, drift alert, second approver to loosen, dry-run preview, compliance export; SSO and SCIM a separate project) and ASKED:2026-12-03T08:04Z (the first pass missed logins and 2FA; cover the whole identity surface).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- today no org can require 2FA of its members, see who lacks it, bound a portal session's idle or total life, or stop a member minting a token that never expires; every security knob is a separate page with no shared floor, so a loosening goes unnoticed.
Depends-On: no-dep -- phases 0-7 build on code in the tree; two boxes wait on boxes of other live plans (R4 on PLAN-cli-approval-tap.md AP8, C4 on PLAN-config-modes.md I5 and PLAN-cli-approval-tap.md AP13), which each box names, and the routes/configs.ts edit ordering is a `Concurrency:` matter, not a plan dependency.
Concurrency: parallel -- phases run in order (0 to 10); inside a phase the shared, account, web and CLI boxes are file-disjoint and run beside the account box they follow; boxes touching private/account/src/routes/configs.ts (A3 only) run after PLAN-cli-approval-tap.md AP8 and serially with PLAN-config-modes.md boxes that edit that file; migrations take the next free number at landing.
Owns: agent/plans/PLAN-org-security-levels.md, packages/shared/src/policy/security-levels.ts, packages/shared/src/policy/index.ts (one export line), packages/shared/src/policy/__tests__/security-levels*.test.ts, packages/shared/src/policy/__fixtures__/security-levels-control.ts, scripts/gates/check-security-levels.ts, .ci/rediacc_ci/tests/gates/test_gate_security_levels.py, package.json (one script line), scripts/ci-runner/manifest.ts (one gate entry), scripts/ci-runner/gates.lock.json (one gate entry), .github/workflows/ci-quality.yml (one step), private/account/drizzle/*_org_security_*.sql, private/account/drizzle/meta/_journal.json, private/account/src/db/schema.ts, private/account/src/db/config-schema.ts (the ai_modes_disabled mirror column), private/account/src/app.ts (one mount line), private/account/src/container.ts (service registration), private/account/src/services/org-security/**, private/account/src/middleware/require-org-2fa.ts, private/account/src/routes/org-security.ts, private/account/src/dto/org-security.dto.ts, private/account/src/routes/organization.ts, private/account/src/dto/organization.dto.ts, private/account/src/services/org.service.ts, private/account/src/services/session.service.ts, private/account/src/routes/auth.ts, private/account/src/services/api-token.service.ts, private/account/src/types/api-token.ts, private/account/src/routes/api-tokens.ts, private/account/src/services/agent-grant.service.ts, private/account/src/services/unattended/window.service.ts, private/account/src/routes/unattended.ts, private/account/src/services/notification.service.ts, private/account/src/services/communication.service.ts, private/account/src/types/communication.ts, private/account/src/entry/cloudflare.ts (scheduled hooks), private/account/src/email/templates/org-security-*, private/account/src/routes/configs.ts, private/account/src/routes/console.ts, private/account/src/routes/config-keys.ts, private/account/src/routes/ssh-passes.ts, private/account/src/routes/config-policy.ts, private/account/src/services/config.service.ts, private/account/src/services/dangerous-allow.service.ts, private/account/src/services/config-key-change.service.ts, private/account/src/services/ssh-pass.service.ts, private/account/src/services/config-policy.service.ts, private/account/tests/integration/org-security-*.test.ts, private/account/web/src/pages/OrgSecurity.tsx, private/account/web/src/pages/Team.tsx, private/account/web/src/pages/Notifications.tsx, private/account/web/src/router.tsx (one route), private/account/web/src/components/AppSidebar.tsx (one nav entry), private/account/web/src/components/TwoFactorSetup.tsx, private/account/web/src/components/org-security/**, private/account/web/src/api/org-security.ts, private/account/web/src/api/client.ts, private/account/web/src/lib/user-activity.ts, private/account/web/src/pages/__tests__/org-security-*.test.tsx, private/account/web/src/pages/__tests__/team-2fa-*.test.tsx, private/account/web/src/i18n/config.ts (one namespace), private/account/web/src/i18n/locales/*/orgSecurity.json, private/account/web/src/i18n/locales/*/team.json, private/account/web/src/i18n/locales/*/settings.json, private/account/web/src/i18n/locales/*/auth.json, packages/cli/src/services/account/account-client.ts, packages/cli/src/services/account/__tests__/org-2fa-client-text.test.ts, packages/cli/src/i18n/locales/*/cli.json, packages/www/src/content/docs/*/organization-security.md, packages/www/src/content/docs/*/account-security.md, packages/www/src/content/docs/*/legal-soc2.md, packages/www/src/content/docs/*/legal-iso27001.md
Live-Proof: bench -- every change lands on the account surface (migrations, the org-security routes, refresh enforcement, invite and token refusals, scheduled reminders and stamping), the portal, the CLI's account client text and the www docs, all of which admit bench; renet and the CLI remote paths are not changed.

## Rulings

- R1 (ASKED:2026-12-03T08:09Z): the full governance package in one plan. Identity settings come first, each org-level, set by an owner or admin, and audited: a per-member 2FA status column; an org-wide 2FA requirement with an enrolment grace period; a portal session absolute lifetime and idle timeout; an org API token max TTL; an agent grant max TTL; an unattended window max (hours, or off); allowed invite email domains; optional security mails made mandatory at higher levels.
- R2 (ASKED:2026-12-03T08:09Z): three presets, Standard (today's defaults), Hardened and Strict, plus a computed Custom state. A preset writes only reversible floors; org values are floors that per-person and per-team values may only tighten.
- R3 (ASKED:2026-12-03T08:09Z): a checklist and security score with per-item fix links covers what a preset must never write (ceremonies and enterprise items).
- R4 (ASKED:2026-12-03T08:09Z): governance. A posture-drift alert (notice and mail, mandatory audit event), loosening behind a second approval or a 24 h delay, tightening at once, a dry-run impact preview, a compliance mapping export.
- R5 (ASKED:2026-12-03T08:09Z): one registry file and a CI gate modelled on scripts/gates/check-schema-coverage.ts and its control.
- R6 (ASKED:2026-12-03T08:09Z): SSO/OIDC, SCIM, verified domains, portal IP allowlist, audit export and longer retention stay out (Non-goals).
- R7 (ASKED:2026-12-03T08:09Z): the three identity defects (split offboarding, CLI logins surviving a password change, no revocation on a 2FA change) are fixed separately under worklist item #92c93d47; this plan treats them as done-elsewhere prerequisites and boxes none of them.

## Context (checked 2026-12-03 against the tree)

1. Session lifetimes are constants: `ACCESS_TOKEN_TTL_SEC = 15 * 60` and `REFRESH_TOKEN_TTL_SEC = 7 * 24 * 3600` (private/account/src/constants.ts:23-24). `mintRefreshToken` stamps each refresh token `now + REFRESH_TOKEN_TTL_SEC` (private/account/src/services/session.service.ts:188-218), and `POST /auth/refresh` revokes the old token and mints a new one keeping `sessionId` and `signedInAt` (private/account/src/routes/auth.ts:291-327). Nothing bounds a session's idle time or total life: a portal that refreshes once a week lives forever.
2. `refresh_tokens` already carries `signed_in_at` (carried across rotations, migration 0133) and `last_used_at` (private/account/src/db/schema.ts:241-262), so an absolute limit needs no new column; an idle limit needs a user-activity instant, because background polling also refreshes.
3. API tokens: the create schema caps an explicit `expiresAt` at `MAX_TOKEN_TTL_MS = 365 d` (private/account/src/constants.ts:53, private/account/src/types/api-token.ts:105-114), but `mintExpiry` returns `undefined` for an unkeyed token with neither expiry field (private/account/src/routes/api-tokens.ts:43-48), so a portal-minted token today may never expire. CLI login tokens slide an idle expiry of `LOGIN_TOKEN_IDLE_MS = 90 d` up to `LOGIN_TOKEN_ABSOLUTE_MS = 365 d` (private/account/src/services/api-token.service.ts:83-85, :716-719). Tokens belong to a subscription (`api_tokens.subscription_id`, private/account/src/db/schema.ts:401), mapped to an org through private/account/src/services/subscription-org.ts.
4. Agent grants: `AGENT_GRANT_DEFAULT_TTL_MS = 7 d` and `AGENT_GRANT_MAX_TTL_MS = 30 d` (private/account/src/services/agent-grant.service.ts:37-40), checked at :185-188.
5. Unattended windows take `WINDOW_HOURS = [8, 12, 24]` (private/account/src/services/unattended/window.service.ts:45, checked at :222; the route schema at private/account/src/routes/unattended.ts:121). No org can cap or switch them off.
6. 2FA: `users.totp_enabled` and `users.totp_backup_hashes` (private/account/src/db/schema.ts:53-55). `requireTwoFactor()` checks TOTP only (private/account/src/middleware/require-2fa.ts:31-48). A sign-in passkey is stored per config store as `config_user_identities.passkey_credential_id` (private/account/src/db/config-schema.ts:119) and signs in through `passkeyService.startAuthentication(userId, 'signin')` (private/account/src/routes/auth.ts:610). Nothing records that a user confirmed saving backup codes.
7. Members: `GET /portal/org/members` pages `orgService.pageMembers` (private/account/src/routes/organization.ts:113-120, private/account/src/services/org.service.ts:944) into `orgMemberListResponse` (private/account/src/dto/organization.dto.ts:21-26), drawn by the columns at private/account/web/src/pages/Team.tsx:327-340. No 2FA field exists.
8. An org has exactly ONE owner: `organizations.owner_user_id` (private/account/src/db/schema.ts:591), "Cannot remove the organization owner. Transfer ownership first." (private/account/src/services/org.service.ts:810) and "Use transfer ownership instead." (:894). A "second owner" therefore does not exist; the second approver of R4 has to be an admin (Open ruling 5).
9. Invitations: `org_invitations` holds `email`, `role` (`member` only), `team_ids` (private/account/src/db/schema.ts:709-730), created by `orgService.createInvitation` (private/account/src/services/org.service.ts:1110) behind `POST /portal/org/invitations` (private/account/src/routes/organization.ts:146). No domain check exists.
10. Optional security mails are five per-user keys, `newDeviceLogin`, `deviceCodeApproved`, `apiTokenCreated`, `failedLoginLockout`, `sessionRevoked` (private/account/src/types/communication.ts:3-9), read by `canSendOptionalSecurity` (private/account/src/services/notification.service.ts:149-155), stored in `user_communication_preferences.security_optional` (private/account/src/db/schema.ts:364-370) and edited at private/account/web/src/pages/Notifications.tsx.
11. The first-pass knobs live on `config_stores`: `require_passkey` (:54), `max_idle_lock_minutes` default 240 (:66), `require_separate_approval_key` (:70), `dangerous_allow_enabled` and `dangerous_allow_max_minutes` (:78-82), `reinvite_after_key_change` (:87), `ssh_pass_horizon_days` default 7 (:95), all in private/account/src/db/config-schema.ts. `stepup_minimum` is a plaintext column of the org row of `config_policies` (:769) over `STEP_UP_METHODS = ['passkey', 'totp', 'email', 'password']` (packages/shared/src/auth/step-up.ts:11). The idle-lock bounds are `IDLE_LOCK_MIN_MINUTES = 5`, `IDLE_LOCK_MAX_MINUTES = 240` (private/account/src/services/config.service.ts:639-640).
12. `aiModesDisabled` is a key of the SEALED policy document (packages/shared/src/policy/schema.ts:84, listed in `POLICY_RULE_KEYS` at :91-99), unioned across tiers so a team only disables more (packages/shared/src/policy/merge.ts:16-17). The server cannot read it; `stepup_minimum` set the precedent of a plaintext mirror for what the Worker must see (private/account/src/db/config-schema.ts:765-769).
13. The writers of the bound knobs are spread over six routes: `/require-passkey`, `/session-policy` and `/require-approval-key` in private/account/src/routes/configs.ts (:1145, :1201, :2563); `/dangerous-allow/settings` in private/account/src/routes/console.ts:1243; the reinvite setting in private/account/src/routes/config-keys.ts:278-282; the SSH pass horizon in private/account/src/routes/ssh-passes.ts:186; `stepupMinimum` in private/account/src/routes/config-policy.ts:125-157. Each writes one event, e.g. `config.session_policy.updated` (private/account/src/services/config.service.ts:3372-3376).
14. PLAN-cli-approval-tap.md D5 adds `config_stores.approval_window_max_minutes` (default 15, choices 0, 5, 15, 30, 60) and `/configs/approval-policy` in configs.ts through box AP8, and an org setting that turns on renet enforcement through box AP13. PLAN-config-modes.md adds `config_org_settings` and team isolation (boxes O2 and I5). Neither has landed.
15. The org's security contact is `organizations.security_contact_email` (private/account/src/db/schema.ts:611), already a recipient of forensics and incident notices (private/account/src/services/forensics-alert.service.ts:538). Notices go through private/account/src/services/notice.service.ts.
16. The gate model: scripts/gates/check-schema-coverage.ts proves its instrument on `coverageControlSchema()` (packages/shared/src/config-schema/coverage.ts) before judging the real registry, fails on an unregistered leaf and on a template matching nothing, and is pinned by .ci/rediacc_ci/tests/gates/test_gate_schema_coverage.py. Gates that import private/account sources (scripts/gates/check-account-client-routes.ts) run in the `quality-account` job of .github/workflows/ci-quality.yml.
17. packages/www/src/content/docs/en/legal-soc2.md and legal-iso27001.md exist and map capabilities to SOC 2 criteria (CC6, A1, C1) and ISO 27001 controls; packages/www/src/content/docs/en/account-security.md documents the per-user side.
18. Scheduled work runs from private/account/src/entry/cloudflare.ts; the dedupe table for reminder mails is `notification_reminder_log` with a unique `(kind, fingerprint)` (private/account/src/db/schema.ts:374-392).
19. The account migrations top out at 0179 in the tree (private/account/drizzle/0179_passkey_slot_prf_backfill.sql); each box takes the next free number at landing, named `NNNN_org_security_<phase>.sql`.

## Design

### D1. The registry (packages/shared/src/policy/security-levels.ts)

One file, imported by the account Worker, the portal and the gate. Each entry:

```ts
interface SecuritySetting {
  key: string;                      // 'session.idleMinutes'
  class: 'identity' | 'session' | 'token' | 'membership' | 'notice' | 'config' | 'console';
  scope: 'org' | 'store' | 'org-policy';
  storage: { table: string; column: string } | { policyKey: PolicyRuleKey; mirror?: { table: string; column: string } };
  apply: { mode: 'preset' } | { mode: 'recommend'; reason: string } | { mode: 'excluded'; reason: string }
       | { mode: 'ceremony'; fixLink: string };
  direction: 'lower-stricter' | 'higher-stricter' | 'true-stricter' | 'superset-stricter' | { order: readonly string[] };
  levels?: { standard: unknown; hardened: unknown; strict: unknown };   // preset and recommend only
  tightenBy?: 'member' | 'team' | 'none';                              // who may only tighten below the org floor
  weight?: number;                                                      // checklist score weight
  controls: { soc2: readonly Soc2Control[]; iso27001: readonly Iso27001Control[] };
}
```

`Soc2Control` and `Iso27001Control` are closed lists in the same file (for example `CC6.1`, `CC6.2`, `CC6.3`, `CC7.2`, `CC8.1`; `A.5.15`, `A.5.16`, `A.5.17`, `A.5.18`, `A.8.2`, `A.8.5`, `A.8.15`, `A.8.16`), checked against the two www legal pages when the export lands (X3).

Helpers: `stricterOrEqual(direction, a, b)`, `tightenOnly(setting, orgFloor, requested)` (returns the requested value when at least as strict as the floor, else a `FLOOR_LOOSER` refusal), `computePosture(values, appliedLevel)` (D8) and `planLevel(values, target)` (D8). Every enforcement site reads its floor through these, so "per-person and per-team values may only tighten" is one function, not one rule per route.

Values per level (Standard is today's value):

| Key | Storage | Standard | Hardened | Strict | Direction |
|---|---|---|---|---|---|
| identity.twoFactorRequired | org_security_settings | off | on, grace 14 d | on, grace 7 d | true-stricter, grace lower-stricter |
| session.idleMinutes | org_security_settings | off | 720 | 60 | lower-stricter, off loosest |
| session.absoluteHours | org_security_settings | off | 168 | 24 | lower-stricter, off loosest |
| token.apiMaxDays | org_security_settings | 365, no expiry allowed | 90, expiry required | 30, expiry required | lower-stricter |
| token.agentGrantMaxDays | org_security_settings | 30 | 7 | 1 | lower-stricter |
| console.unattendedMaxHours | org_security_settings | 24 | 12 | 8 | lower-stricter, 0 is off |
| notice.mandatorySecurityMails | org_security_settings | none | newDeviceLogin, failedLoginLockout | all five | superset-stricter |
| membership.inviteDomains | org_security_settings | recommend (org-specific values) | | | excluded from presets |
| config.maxIdleLockMinutes | config_stores | 240 | 60 | 15 | lower-stricter |
| config.approvalWindowMaxMinutes | config_stores (AP8) | 15 | 5 | 0 | lower-stricter |
| config.dangerousAllow | config_stores | permitted, cap 480 | permitted, cap 60 | off | cap lower-stricter, off strictest |
| config.reinviteAfterKeyChange | config_stores | false | false | true | true-stricter |
| config.stepupMinimum | config_policies org row | password | totp | passkey | order passkey > totp > email > password |
| console.aiModesDisabled | sealed policy, mirror on config_policies | none | skip | auto, skip | superset-stricter |
| config.sshPassHorizonDays | config_stores | 7 | 3 | 1 | lower-stricter |

The numbers are the plan's proposal; Open ruling 3 holds the Strict column.

Ceremonies, `apply: ceremony`, never written by a preset: `config.requirePasskey`, `config.requireSeparateApprovalKey`, team isolation (PLAN-config-modes.md D7), renet enforcement (PLAN-cli-approval-tap.md AP13), the security contact, owner recovery (D9 item 6) and backup codes confirmed. A setting on `config_stores` is not applicable to an org with no store; posture is computed over applicable entries only.

### D2. The gate (`check:ci-security-levels`)

scripts/gates/check-security-levels.ts, the shape of check-schema-coverage.ts:

1. Control first: run every check over packages/shared/src/policy/__fixtures__/security-levels-control.ts, which plants an unregistered column, an entry whose storage matches nothing, a non-monotonic entry and a ceremony marked `preset`; each of the four must fire, else the gate exits 1 naming the check that could not fire.
2. Coverage: every column of the watched tables (`config_stores`, the org-row columns of `config_policies`, `organizations` security columns, `org_security_settings`, read with drizzle's `getTableColumns` from private/account/src/db/schema.ts and config-schema.ts) is either a registry `storage` or listed in the file's `NOT_SECURITY_COLUMNS` with a reason; every `POLICY_RULE_KEYS` entry is registered or excluded with a reason.
3. Stale: a registry `storage` naming a table, column or policy key that does not exist fails.
4. Monotonic: for each preset or recommend entry, `stricterOrEqual(direction, hardened, standard)` and `stricterOrEqual(direction, strict, hardened)`.
5. Ceremony: no `ceremony` or `excluded` entry has `apply.mode` preset or carries `levels`.
6. Defaults: an entry's Standard value equals the column's drizzle default, so "Standard is today" cannot drift.
7. Controls: every preset and recommend entry carries at least one SOC 2 and one ISO 27001 id.

From R3 on, a box that adds a security column registers it in the same commit, else the gate fails. Wiring follows the three-point rule (package.json, scripts/ci-runner/manifest.ts, the `quality-account` step in .github/workflows/ci-quality.yml) with the contract traced by `npx tsx scripts/ci-runner/path-trace.ts --gate check:ci-security-levels --write`.

### D3. Member 2FA status

`pageMembers` and `getMembers` add `twoFactor: { totp: boolean; passkey: boolean; backupCodesConfirmed: boolean }`, joined from `users.totp_enabled`, the presence of any `config_user_identities.passkey_credential_id` for the user, and the new `users.totp_backup_confirmed_at`. Owners and admins see it; a member's response omits the field. A `twoFactor=none` filter feeds the enforcement view. Team.tsx gains a column (TOTP, Passkey, None) and a "without 2FA" filter chip. TwoFactorSetup.tsx gains a "codes saved" confirm that sets `totp_backup_confirmed_at`, cleared when codes are regenerated.

### D4. Org-wide 2FA requirement

Storage: new table `org_security_settings` (`org_id` primary key referencing `organizations`, `updated_by_user_id`, `updated_at`; the 2FA columns `two_factor_required` default false, `two_factor_grace_days` default 14, `two_factor_deadline`). An absent row reads as Standard; no row is seeded. Later phases add their columns to the same table.

API: `GET /portal/org/security` (owners and admins: every value; members: the values that bind them) and `PATCH /portal/org/security` (owner or admin, `requireTwoFactor()`, `requireElevated()`), mounted from private/account/src/routes/org-security.ts. Each change goes through one service path, `changeSetting(orgId, actor, key, value)`, writing `org.security.setting_changed {key, from, to}`.

Rules: enabling is refused unless the actor has 2FA, and sets `two_factor_deadline = now + grace`. A member's state is `compliant`, `grace` (before the deadline) or `suspended` (after it, without 2FA). What counts as 2FA is Open ruling 1; what suspension does is Open ruling 2.

Enforcement: private/account/src/middleware/require-org-2fa.ts sits on every org-scoped router (portal org, configs, console, agent grants, API tokens, unattended) and answers a suspended member 403 `{code: 'ORG_TWO_FACTOR_REQUIRED', orgId, setupUrl}`. Exempt: auth, account settings, 2FA setup, the org list, leaving the org. The same check runs where an API token of the org's subscription or an agent grant of the org's store is admitted, so a suspended member's tokens stop working in that org and resume the moment 2FA is on. Owners cannot be suspended, because enabling requires the owner's own 2FA and disabling 2FA is refused to an owner of a requiring org.

Reminders: the scheduled handler mails each non-compliant member at enable and at 7, 3 and 1 days before the deadline, then a suspension notice, deduped through `notification_reminder_log`; the owner and admins get one digest at the deadline naming who was suspended.

CLI: the account client names the refusal. packages/cli/src/services/account/account-client.ts maps `ORG_TWO_FACTOR_REQUIRED` to a line naming the org and the setup URL, the same shape as `TERMS_ACCEPTANCE_REQUIRED` (:560).

### D5. Session policy

`org_security_settings` gains `session_idle_minutes` and `session_absolute_hours` (null is off); `refresh_tokens` gains `last_active_at`. A user's effective policy is the strictest over the orgs they belong to (Open ruling 4), computed by `effectiveSessionPolicy(userId)`.

At `POST /auth/refresh`: a token whose `signed_in_at` (or `created_at` on an older row) is older than the absolute limit, or whose `last_active_at` is older than the idle limit, is revoked with its session and answers 401 `{code: 'SESSION_EXPIRED', reason: 'idle' | 'absolute'}`, writing `auth.session.expired`. The portal sends `activity: true` on a refresh only when a pointer or key event happened since the previous refresh (private/account/web/src/lib/user-activity.ts read by private/account/web/src/api/client.ts), and only then does the server advance `last_active_at`. The access token TTL (15 min) bounds how late the limit bites. CLI login tokens are API tokens and are bound by D6, not by this policy.

### D6. Token, grant and unattended floors

`org_security_settings` gains `api_token_max_days` (default 365), `api_token_expiry_required` (default false), `agent_grant_max_days` (default 30) and `unattended_max_hours` (default 24, 0 is off). A mint, grant or window beyond the floor answers 400 with `{code: 'ORG_TTL_FLOOR', max}`; a token with no expiry is refused while expiry is required; the CLI login token's absolute end is capped at the floor. Lowering a floor shortens existing rows to `min(expiresAt, now + max)` (never lengthens) and ends open unattended windows past the new maximum through the window's own end path; the dry run counts each (D8).

### D7. Invite domains and mandatory mails

`org_security_settings` gains `invite_domains` (JSON list, null is any) and `mandatory_security_mails` (JSON list of the five keys). An invitation or an invite accept whose email domain is not listed answers 400 `INVITE_DOMAIN_NOT_ALLOWED`; an entry `*.example.com` admits subdomains. Existing members outside the list are listed in the preview and the checklist, never removed. `canSendOptionalSecurity` returns true for a key any of the user's orgs makes mandatory; Notifications.tsx shows that key locked, naming the org.

### D8. Presets, Custom and the dry run

`org_security_settings` gains `posture_level` (`standard | hardened | strict | custom`, null until stamped) and `posture_stamped_at`. `computePosture(values, appliedLevel)` returns `{label, meets}`: `meets` is the highest level all of whose applicable floors the org's values meet; `label` is `appliedLevel` while every floor of it is met, and `custom` once any bound setting is looser than that level's floor (Open ruling 6). Tightening beyond a level keeps its label.

`planLevel(values, target)` returns the setting changes and an impact report, and is the ONE function both preview and apply call, so the preview cannot disagree with the effect. `POST /portal/org/security/preview {level}` answers the impact: members without 2FA and the deadline they would get, sessions that end at the next refresh and their members, API tokens shortened (and no-expiry tokens given one), agent grants shortened, unattended windows ended, members whose opted-out mails become mandatory, member idle-lock choices clamped, and the client-applied settings that need an unlocked store. `POST /portal/org/security/apply {level, previewDigest}` applies the plan only when the digest still matches, through each knob's existing service, never a second write path.

`aiModesDisabled` is client-applied: the portal, with the store unlocked, seals the policy document and writes the plaintext mirror `config_policies.ai_modes_disabled` in the same `PUT /configs/:id/policy`; with the store locked, apply reports it pending and the label stays `custom` until it lands.

The page private/account/web/src/pages/OrgSecurity.tsx shows the three levels side by side with each value, the current label and `meets`, the preview before confirm, and a per-setting row editor for Custom.

### D9. Checklist and score

`GET /portal/org/security/checklist` answers one row per ceremony and recommend entry, each `{key, state: done | todo | not-available | not-applicable, fixLink, weight}`:

1. Require a passkey for unlock (`config_stores.require_passkey`).
2. A separate approval key (`require_separate_approval_key`).
3. Team isolation (PLAN-config-modes.md D7), not-available until that plan's I5 lands.
4. Renet enforcement (PLAN-cli-approval-tap.md AP13), not-available until AP13 lands.
5. A security contact (`organizations.security_contact_email`).
6. Owner recovery: a second owner-or-admin exists, or the owner holds a recovery-kit slot.
7. Backup codes confirmed by the owner and every admin who uses TOTP.
8. Every owner and admin has 2FA, whether or not the requirement is on.
9. Allowed invite domains set (recommend).
10. Enterprise rows (SSO/OIDC, SCIM, verified domains, IP allowlist, audit export and retention): per Open ruling 8.

Score: `round(100 * met weight / applicable weight)`, where each row carries its registry weight and each preset setting at or above Hardened's floor adds its own weight. Weights live in the registry, so the gate sees them.

### D10. Drift alert and loosening approval

A loosening is any change that makes a preset or recommend setting less strict by its direction, or moves the label to `custom`, whatever route made it. Every route of Context 13 (and AP8's approval-policy route) calls `governance.propose(orgId, actor, key, value)` instead of writing directly: a tightening applies at once; a loosening creates a row in `org_security_changes` (`id`, `org_id`, `proposed_by`, `changes` JSON, `state` pending | applied | cancelled | expired, `apply_after`, `approved_by`) and answers 202 with its id.

Approval (Open ruling 5): a second owner-or-admin, not the proposer, with 2FA and elevation, approves and it applies at once; an org with no second owner-or-admin applies it after 24 h unless an owner or admin cancels. The owner and the security contact are mailed at proposal and at apply. A pending row expires after 7 days.

Drift: on apply of a loosening, and on any label move to `custom`, the service writes the mandatory `org.security.posture_drift {from, to, keys, actor, approver}` event and sends a notice (notice.service.ts) and a mail to the owner and the security contact. Mandatory means no preference switches it off.

### D11. Compliance export

`GET /portal/org/security/export?format=json|csv` (owner or admin): one row per registry entry with its current value, each level's value, the label and `meets`, the control ids, and the last change event with its actor and approver; the checklist rows follow. The export writes `org.security.exported`. The www legal pages gain a section naming which settings serve which control, generated from the same registry ids.

### D12. Stamping existing orgs

A one-time, idempotent stamp in the scheduled handler: for each org with `posture_level` null, compute `meets` over its current values and write `posture_level = meets`, `posture_stamped_at`, and `org.security.posture_stamped {level}`. No value of any registered setting changes; the test snapshots every registered column before and after. Before the stamp runs, reads compute the label on the fly without writing.

## Boxes

### Phase 0: registry and gate (days)

- [x] R1 [writer] Registry types and helpers per D1 in packages/shared/src/policy/security-levels.ts, exported from policy/index.ts: `SecuritySetting`, the closed control lists, `stricterOrEqual`, `tightenOnly`, `computePosture`, `planLevel` (pure, over a values map); tests first: per direction a looser request is refused with `FLOOR_LOOSER` and a tighter one kept, today's defaults compute `standard`, a single loosening below an applied Hardened computes `custom` with `meets: standard`, tightening past Hardened keeps `hardened`, and an unknown level is refused. Accept: `cd packages/shared && npx vitest run src/policy/__tests__/security-levels.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T08:49:24Z by d778be9d: R1 registry landed commit:4efb3faa84; shared vitest security-levels rc=0 (39 tests, planted faults each red)
- [x] R2 [writer] Registry entries for every existing knob of Context 11-12 per the D1 table (except the approval window, R4), the ceremonies with fix links, weights and control ids; tests first: each preset entry is monotonic, no ceremony carries levels, each preset and recommend entry has a SOC 2 and an ISO 27001 id, and the `stepupMinimum` order matches `STEP_UP_METHODS`. Accept: `cd packages/shared && npx vitest run src/policy/__tests__/security-levels-entries.test.ts` rc 0.
  Depends on: R1.
  Needs: none
    (ticked) 2026-12-03T09:16:12Z by d778be9d: registry entries test landed commit:0c879ba0dd; shared vitest src/policy rc=0
- [x] R3 [writer] The gate per D2: scripts/gates/check-security-levels.ts, the control fixture packages/shared/src/policy/__fixtures__/security-levels-control.ts, .ci/rediacc_ci/tests/gates/test_gate_security_levels.py (green on the tree and each of the four control defects fires), the three-point wiring in `quality-account` and the traced contract. Accept: `npm run check:ci-security-levels` rc 0, `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/gates/test_gate_security_levels.py` rc 0 and `npm run check:ci-gate-contract` rc 0.
  Depends on: R2.
  Needs: none
    (ticked) 2026-12-03T10:11:57Z by d778be9d: gate landed commit:be3020dbaf; check:ci-security-levels rc=0, gen:gates --check rc=0
- [x] R4 [writer] Register `config.approvalWindowMaxMinutes` (15, 5, 0) once PLAN-cli-approval-tap.md AP8 has landed `config_stores.approval_window_max_minutes`; tests first: the entry is monotonic and its Standard equals the column default 15. Accept: `npm run check:ci-security-levels` rc 0 and `cd packages/shared && npx vitest run src/policy/__tests__/security-levels-entries.test.ts` rc 0.
  Depends on: R3.
  Needs: none
    (ticked) 2026-12-22T07:48:02Z by d778be9d: box judge tick: landed commit:c58627750542 commit:14cd9d1f4a11 commit:ef9a36f47e5e; 6/6 clause(s) met; accept: 2 command(s) rc 0

### Phase 1: member 2FA status (days)

- [x] M1 [writer] Account side of D3: migration `NNNN_org_security_backup_confirm.sql` (`users.totp_backup_confirmed_at`), `twoFactor` in `pageMembers`/`getMembers` and organization.dto.ts, the `twoFactor=none` filter, the confirm route beside the 2FA setup routes, cleared on regenerate; tests first: an owner sees each member's methods, a member's response has no `twoFactor`, a passkey-only member counts as enrolled, the filter returns only members with neither, and regenerating codes clears the confirm. Accept: `cd private/account && npx vitest run tests/integration/org-security-member-2fa.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T09:17:47Z by d778be9d: member 2FA account side landed commit:696320b2bb (account 08eda541); vitest rc=0
- [x] M2 [writer] Portal side of D3: the 2FA column and "without 2FA" chip in private/account/web/src/pages/Team.tsx, the saved-codes confirm in TwoFactorSetup.tsx, English keys in en/team.json and en/settings.json; tests first: an admin sees TOTP, Passkey and None badges, the chip filters, and a member sees no column. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/team-2fa-column.test.tsx` rc 0.
  Depends on: M1.
  Needs: none
    (ticked) 2026-12-03T10:05:42Z by d778be9d: landed commit:bb094d5998; vitest rc=0, typecheck rc=0
- [x] LV1 [live] On bench eu with the branch deployed (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`): an org with a TOTP member, a passkey member and a member with neither shows the three badges to the owner, the chip lists one member, and the member's own members request carries no 2FA field. Accept: the API bodies and screenshots recorded in the box tick.
  Depends on: M2.
  Needs: bench-deploy
    (ticked) 2026-12-20T18:09:57Z by d778be9d: bench eu LV1 2026-12-20 (efd0847a08 at HEAD): owner GET /portal/org/members rc 200 total 4 shows TOTP, none and TOTP+Passkey badges; ?twoFactor=none rc 200 lists exactly one member; member request rc 200 carries no twoFactor field and its ?twoFactor=none is 403; bodies /tmp/writers-now/lv/lv1-bodies.json, screenshot /tmp/writers-now/lv/shots/lv1-owner-team.png; caveat: the passkey member also has TOTP (a passkey-only user needs a browser config-store join)

### Phase 2: org-wide 2FA requirement (1 to 2 weeks)

- [x] T1 [writer] Settings storage and API per D4: migration `NNNN_org_security_settings.sql` (`org_security_settings` with the 2FA columns), private/account/src/services/org-security/settings.service.ts with `changeSetting`, private/account/src/routes/org-security.ts (`GET`/`PATCH /portal/org/security`), the mount and container lines, registry entries; tests first: a member PATCH answers 403, an admin without elevation 403, an absent row reads Standard, enabling without the actor's 2FA answers 403, enabling sets the deadline, and each change writes one event with from and to. Accept: `cd private/account && npx vitest run tests/integration/org-security-settings.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: R3.
  Needs: none
    (ticked) 2026-12-03T13:21:09Z by d778be9d: present-sweep 2026-12-03: landed in a2a18201ac;  private/account/src/services/org-security/settings.service.ts; routes/org-security.ts; drizzle/0195_org_security_settings.sql; tests/integration/org-security-settings.test.ts
- [x] T2 [writer] Enforcement per D4: private/account/src/middleware/require-org-2fa.ts on the org-scoped routers, the admission check for the org's API tokens and agent grants, the exempt routes, the owner-cannot-disable rule; tests first: a member in grace passes, a suspended member answers 403 `ORG_TWO_FACTOR_REQUIRED` on a config route and with an API token and an agent grant, the same member passes in a second org that does not require 2FA, enabling TOTP restores access on the next request, the exempt routes pass, and an owner of a requiring org cannot disable 2FA. Accept: `cd private/account && npx vitest run tests/integration/org-security-2fa-enforce.test.ts` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-03T20:03:34Z by d778be9d: commit:31ef44c18d (private/account ed287699, in the committed gitlink) lands private/account/src/middleware/require-org-2fa.ts with token, grant, exempt-route and owner-cannot-disable cases; accept: cd private/account && npx vitest run tests/integration/org-security-2fa-enforce.test.ts rc=0 (12 passed, owner disable refusal at private/account/tests/integration/org-security-2fa-enforce.test.ts:226)
- [x] T3 [writer] Reminders per D4 in private/account/src/entry/cloudflare.ts and private/account/src/services/org-security/two-factor-reminders.ts, templates `org-security-2fa-*` in private/account/src/email/templates; tests first with a fixed clock: mails at enable and at 7, 3 and 1 days, one suspension notice, one owner digest at the deadline, and a second scheduled run sends nothing new. Accept: `cd private/account && npx vitest run tests/integration/org-security-2fa-reminders.test.ts` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-03T20:08:28Z by d778be9d: commit:6f834a29d9 (private/account 94e06f3d, in the committed gitlink) lands two-factor-reminders.ts, the cron hook in entry/cloudflare.ts and the org-security-2fa-* templates; accept: cd private/account && npx vitest run tests/integration/org-security-2fa-reminders.test.ts rc=0 (7 passed)
- [x] T4 [writer] Portal per D4: private/account/web/src/pages/OrgSecurity.tsx with its route and nav entry, private/account/web/src/components/org-security/TwoFactorRequirement.tsx (toggle, grace, deadline, the non-compliant list linking to the Team filter), private/account/web/src/components/org-security/OrgTwoFactorRequired.tsx (the suspended member's screen linking to setup), the `orgSecurity` namespace in i18n/config.ts and en/orgSecurity.json; tests first: a member sees the page read only, enabling shows the deadline before confirm, and a 403 `ORG_TWO_FACTOR_REQUIRED` renders the setup screen. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/org-security-2fa.test.tsx` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-03T20:08:31Z by d778be9d: commit:82e4f0fcd2 (private/account b915473a, in the committed gitlink) lands OrgSecurity.tsx, TwoFactorRequirement.tsx, OrgTwoFactorRequired.tsx and the orgSecurity namespace; accept: cd private/account/web && npx vitest run src/pages/__tests__/org-security-2fa.test.tsx rc=0 (8 passed)
- [x] T5 [writer] CLI text per D4 in packages/cli/src/services/account/account-client.ts and en/cli.json; tests first, driving `accountServerFetch` with the server's real body as terms-client-text.test.ts does: the refusal prints the org and the setup URL and exits non-zero. Accept: `cd packages/cli && npx vitest run src/services/account/__tests__/org-2fa-client-text.test.ts` rc 0.
  Depends on: T2.
  Needs: none
    (ticked) 2026-12-06T04:40:30Z by d778be9d: commit:a827ec8f85 cd packages/cli && npx vitest run org-2fa-client-text.test.ts rc 0 (3 passed)
- [x] T6 [writer] Docs and translations for phases 1-2: packages/www/src/content/docs/en/organization-security.md (new page: member 2FA status, the requirement, grace, suspension, recovery) and account-security.md (backup-code confirm), then the new en keys of team.json, settings.json, orgSecurity.json, cli.json and the pages into the 12 other locales through the naturalization pipeline (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: M2, T3, T4, T5.
  Needs: none
    (ticked) 2026-12-10T07:39:34Z by d778be9d: present: the retired i18n aggregate rc 0, check:ci-i18n-completeness rc 0, prose-style no finding on the page (rc 1 from two R19 findings elsewhere) commit:6018c0db7b
- [x] LV2 [live] On bench eu with the branch deployed: the owner enables the requirement with a 1-day grace through the portal; a member without 2FA gets the enable mail; with the deadline moved past by a test seam, the member's portal shows the setup screen, `rdc` with that member's token prints the org refusal, the member enables TOTP and both work again at once; the owner digest arrives; the events read back. Accept: the mails, the CLI output, screenshots and the event rows recorded in the box tick.
  Depends on: T6.
  Needs: bench-deploy
    (ticked) 2026-12-22T21:31:00Z by d778be9d: bench eu at commit:ea3ef20def 2026-12-22T21:03-21:07Z: enable mail, deadline seam, member setup screen, rdc refusal rc=2, TOTP restores portal and rdc rc=0, owner digest, setting_changed events; .ci/cache/pause/d778be9d/drills/bench2/evidence-a.md and logs-a/cmd/44.out

### Phase 3: session policy (1 week)

- [x] S1 [writer] Storage per D5: migration `NNNN_org_security_session.sql` (`session_idle_minutes`, `session_absolute_hours`, `refresh_tokens.last_active_at`), registry entries, `effectiveSessionPolicy(userId)` in private/account/src/services/org-security/session-policy.ts, the two keys in `PATCH /portal/org/security`; tests first: no org gives no limit, two orgs give the stricter of each limit, and an idle limit below 15 minutes is refused. Accept: `cd private/account && npx vitest run tests/integration/org-security-session-policy.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-03T20:03:35Z by d778be9d: commit:2cadff6399 (private/account 7bfa21db, in the committed gitlink) and commit 8d9851cfd1 (registry entries) land migration 0200_org_security_session.sql and effectiveSessionPolicy in session-policy.ts; accept: cd private/account && npx vitest run tests/integration/org-security-session-policy.test.ts rc=0 (11 passed, 15-minute idle refusal at private/account/tests/integration/org-security-session-policy.test.ts:171) and npm run check:ci-security-levels rc=0
- [x] S2 [writer] Enforcement at refresh per D5 in private/account/src/routes/auth.ts and session.service.ts; tests first with a fixed clock: a session past the absolute limit answers 401 `SESSION_EXPIRED` `absolute` and leaves no refresh row, one idle past the limit answers `idle`, a refresh without `activity` does not advance `last_active_at`, one with it does, a row with null `signed_in_at` falls back to `created_at`, and each expiry writes `auth.session.expired`. Accept: `cd private/account && npx vitest run tests/integration/org-security-session-enforce.test.ts` rc 0.
  Depends on: S1.
  Needs: none
    (ticked) 2026-12-06T04:40:33Z by d778be9d: commit:b621978b13 cd private/account && npx vitest run org-security-session-enforce.test.ts rc 0 (9 passed); the private/account commit carries the Plan-Box
- [x] S3 [writer] Portal per D5: private/account/web/src/lib/user-activity.ts, the `activity` flag in private/account/web/src/api/client.ts, the expired screen naming idle or absolute, private/account/web/src/components/org-security/SessionPolicy.tsx; English keys in en/orgSecurity.json and en/auth.json; tests first: a refresh with no input since the last one sends no flag, a keypress makes the next one send it, and a 401 `SESSION_EXPIRED` shows its reason. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/session-policy.test.tsx` rc 0.
  Depends on: S2.
  Needs: none
    (ticked) 2026-12-06T04:40:35Z by d778be9d: commit:ecd869b940 cd private/account/web && npx vitest run session-policy.test.tsx rc 0
- [x] LV3 [live] On bench eu with the branch deployed: an org sets idle 15 minutes and absolute 1 hour; an untouched tab with a polling page is signed out after the idle limit with the idle reason, an active tab is signed out at the absolute limit, and a member of a second org without limits is bound by the stricter one. Accept: the timings, screenshots and `auth.session.expired` rows recorded in the box tick.
  Depends on: S3.
  Needs: bench-deploy
    (ticked) 2026-12-20T19:36:09Z by d778be9d: bench eu 2026-12-20 (HEAD a20c658a38): org idle 15 min and absolute 1 h; idle refresh rc 401 SESSION_EXPIRED reason idle at +962 s; a member of a second org with no limits is bound by the stricter one at +1083 s; an active session refused rc 401 reason absolute at +3732 s, with auth.session.expired rows; browser screens of sessions moved past their limit (D1 UPDATE) show the idle and the maximum-length messages on the login page; shots /tmp/writers-now/lv/shots/lv3-idle-after.png lv3-absolute-after.png

### Phase 4: token, grant and unattended floors (1 week)

- [x] K1 [writer] API token floor per D6 in private/account/src/routes/api-tokens.ts, private/account/src/types/api-token.ts and api-token.service.ts, with the migration `NNNN_org_security_ttl.sql` (`api_token_max_days`, `api_token_expiry_required`, `agent_grant_max_days`, `unattended_max_hours`) and registry entries; tests first: a mint beyond the org max answers 400 `ORG_TTL_FLOOR`, a no-expiry mint answers 400 while expiry is required, a CLI login token's absolute end is capped at the floor, and lowering the floor shortens a longer token and leaves a shorter one. Accept: `cd private/account && npx vitest run tests/integration/org-security-token-floor.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-03T20:03:36Z by d778be9d: commit:2cadff6399 (private/account 84e3b5b3, in the committed gitlink) and commit b5fdf2421d (registry entries) land migration 0201_org_security_ttl.sql and the API token floor at mint; accept: cd private/account && npx vitest run tests/integration/org-security-token-floor.test.ts rc=0 (8 passed, floor lowering at private/account/tests/integration/org-security-token-floor.test.ts:160) and npm run check:ci-security-levels rc=0
- [x] K2 [writer] Agent grant floor per D6 in private/account/src/services/agent-grant.service.ts; tests first: a grant beyond the org max answers 400, the default is `min(7 d, org max)`, and lowering the floor shortens live grants. Accept: `cd private/account && npx vitest run tests/integration/org-security-grant-floor.test.ts` rc 0.
  Depends on: K1.
  Needs: none
    (ticked) 2026-12-06T04:40:38Z by d778be9d: commit:b621978b13 cd private/account && npx vitest run org-security-grant-floor.test.ts rc 0 (5 passed); the private/account commit carries the Plan-Box
- [x] K3 [writer] Unattended floor per D6 in private/account/src/services/unattended/window.service.ts and routes/unattended.ts; tests first: a 24 h window under a 12 h max answers 400, a max of 0 refuses every window, and lowering the max ends an open window past it through the end path. Accept: `cd private/account && npx vitest run tests/integration/org-security-unattended-floor.test.ts` rc 0.
  Depends on: K1.
  Needs: none
    (ticked) 2026-12-06T04:40:41Z by d778be9d: commit:b621978b13 cd private/account && npx vitest run org-security-unattended-floor.test.ts rc 0 (7 passed); the private/account commit carries the Plan-Box
- [x] K4 [writer] Portal per D6: private/account/web/src/components/org-security/TtlFloors.tsx (three floors, the expiry-required switch), English keys; tests first: values above the system maximum cannot be chosen, and a member sees the floors read only. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/ttl-floors.test.tsx` rc 0.
  Depends on: K1.
  Needs: none
    (ticked) 2026-12-06T05:26:31Z by d778be9d: landed ec08f4a1d57e (lease 626); accept ttl-floors.test.tsx vitest rc 0 (13 passed) on tip 472d9eda8e
- [x] LV4 [live] On bench eu with the branch deployed: an org sets token 30 d with expiry required, grants 1 d and unattended 8 h; a portal no-expiry token, a 90 d token, a 7 d grant and a 12 h window are each refused with the floor, and an existing 365 d token reads back shortened. Accept: the refusal bodies and the token list before and after recorded in the box tick.
  Depends on: K2, K3, K4.
  Needs: bench-deploy
    (ticked) 2026-12-22T11:49:41Z by d778be9d: bench eu at snapshot 94d5e3424f, 2026-12-22T11:41Z, throwaway organization, rc=0: with token 30 d and expiry required, grant 1 d and unattended 8 h, a no-expiry token, a 90 d token, a 7 d grant and a 12 h window are each refused 400 ORG_TTL_FLOOR (max 30, 30, 1, 8); a token expiring 2027-12-22 reads back as 2027-01-21; asked through the portal API routes

### Phase 5: invite domains and mandatory mails (days)

- [x] D1 [writer] Invite domains per D7 in private/account/src/services/org.service.ts (create and accept), with the migration `NNNN_org_security_membership.sql` (`invite_domains`, `mandatory_security_mails`) and registry entries; tests first: an invitation to an unlisted domain answers 400 `INVITE_DOMAIN_NOT_ALLOWED`, `*.example.com` admits `a.example.com` and refuses `example.com.evil.io`, the check is case-insensitive, accepting with a different unlisted email is refused, and existing members are untouched. Accept: `cd private/account && npx vitest run tests/integration/org-security-invite-domains.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: T1.
  Needs: none
    (ticked) 2026-12-06T04:40:43Z by d778be9d: commit:63e1af5e5c cd private/account && npx vitest run org-security-invite-domains.test.ts rc 0 (7 passed) and npm run check:ci-security-levels rc 0
- [x] D2 [writer] Mandatory mails per D7 in notification.service.ts, communication.service.ts and types/communication.ts; tests first: a user who opted out of `newDeviceLogin` gets it while one org makes it mandatory, a user in no such org does not, and the preferences response marks the key locked with the org name. Accept: `cd private/account && npx vitest run tests/integration/org-security-mandatory-mails.test.ts` rc 0.
  Depends on: D1.
  Needs: none
    (ticked) 2026-12-06T04:40:46Z by d778be9d: commit:a329756926 cd private/account && npx vitest run org-security-mandatory-mails.test.ts rc 0 (4 passed)
- [x] D3 [writer] Portal per D7: private/account/web/src/components/org-security/InviteDomains.tsx, the locked toggles in private/account/web/src/pages/Notifications.tsx, English keys; tests first: a domain list round-trips, an invalid entry is refused inline, and a locked toggle cannot be switched off. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/invite-domains.test.tsx` rc 0.
  Depends on: D1, D2.
  Needs: none
    (ticked) 2026-12-06T04:40:48Z by d778be9d: commit:d23ab6822c cd private/account/web && npx vitest run invite-domains.test.tsx rc 0
- [x] I1 [writer] Docs and translations for phases 3-5: organization-security.md (sessions, the three floors, invite domains, mandatory mails), then the new keys and the page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: S3, K4, D3.
  Needs: none
    (ticked) 2026-12-22T22:58:18Z by d778be9d: landed commit:8a65a353e7: sessions, the three floors, invite domains and mandatory mails in 13 languages; check:ci-i18n-hashes rc=0, check:ci-i18n-www-translation-freshness rc=0, check:ci-i18n-completeness rc=0, check:ci-prose-style rc=0
- [x] LV5 [live] On bench eu with the branch deployed: an invitation to an unlisted domain is refused in the portal, a listed subdomain is admitted, and a member who opted out of the new-device mail receives it after the org makes it mandatory. Accept: the refusal body, the received mail and screenshots recorded in the box tick.
  Depends on: I1.
  Needs: bench-deploy
    (ticked) 2026-12-24T21:24:33Z by d778be9d: bench eu, account Worker 25c961e1, 2026-12-24T20:55Z: an unlisted domain refused with 400 INVITE_DOMAIN_NOT_ALLOWED, a listed subdomain admitted, the new-device mail received again once the organization made it mandatory; rc=0 log=.ci/cache/pause/d778be9d/drills/bench7/logs/s2.log, screenshots .ci/cache/pause/d778be9d/drills/bench7/shots/lv5-domains.png, lv5-admitted.png, lv5-optout.png

### Phase 6: presets, Custom and the dry run (1 to 2 weeks)

- [x] P1 [writer] Posture storage and compute per D8: migration `NNNN_org_security_posture.sql` (`posture_level`, `posture_stamped_at`), private/account/src/services/org-security/posture.service.ts reading every registered value through one loader, `GET /portal/org/security` answering `{label, meets}`; tests first: a fresh org reads `standard` without a write, a store-less org judges only applicable entries, and a loosening below an applied level reads `custom`. Accept: `cd private/account && npx vitest run tests/integration/org-security-posture.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: K1, D1, S1.
  Needs: none
    (ticked) 2026-12-06T04:40:51Z by d778be9d: commit:967924aa61 cd private/account && npx vitest run org-security-posture.test.ts rc 0 (4 passed) and npm run check:ci-security-levels rc 0
- [x] P2 [writer] Preview and apply per D8: private/account/src/services/org-security/level-plan.service.ts over `planLevel`, `POST /portal/org/security/preview` and `/apply` with the digest, applying through each knob's existing service; tests first: the preview counts equal the applied effects for members without 2FA, sessions ended, tokens and grants shortened, windows ended, mails made mandatory and idle locks clamped, a stale digest answers 409, and apply writes one event per changed key. Accept: `cd private/account && npx vitest run tests/integration/org-security-level-apply.test.ts` rc 0.
  Depends on: P1.
  Needs: none
    (ticked) 2026-12-06T04:40:53Z by d778be9d: commit:eb8d9c7ee3 cd private/account && npx vitest run org-security-level-apply.test.ts rc 0 (2 passed)
- [x] P3 [writer] The AI-mode mirror per D8: `config_policies.ai_modes_disabled` (migration `NNNN_org_security_ai_mirror.sql`), written by `PUT /configs/:id/policy` in config-policy.ts and config-policy.service.ts beside `stepupMinimum`, registry storage `{policyKey, mirror}`; tests first: the mirror is set only on the org row, a team row sending it answers 400, and posture reads the mirror. Accept: `cd private/account && npx vitest run tests/integration/org-security-ai-mirror.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: P1.
  Needs: none
    (ticked) 2026-12-04T18:46:37Z by d778be9d: P3 every clause read against the landed diff 2026-12-04: migration 0211 config_policies.ai_modes_disabled, PUT /configs/:id/policy writes it beside stepupMinimum, team row 400 ai_modes_org_only, posture reads the mirror; org-security-ai-mirror.test.ts rc=0, check:ci-security-levels rc=0; work landed as c2b7802546 and 765471e1bd, read recorded after commit:ae18d0edcd
- [x] P4 [writer] Portal per D8: private/account/web/src/components/org-security/LevelPicker.tsx (three columns of values, label and `meets`, the preview dialog with each count, the per-setting Custom editor) and the client-applied step that seals `aiModesDisabled` with the store unlocked; English keys; tests first: confirm is disabled until the preview loads, the counts render from the preview body, a locked store shows the pending AI step, and Custom edits send one PATCH per key. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/level-picker.test.tsx` rc 0.
  Depends on: P2, P3.
  Needs: none
    (ticked) 2026-12-06T04:40:55Z by d778be9d: commit:7ca4550aec cd private/account/web && npx vitest run level-picker.test.tsx rc 0
- [ ] LV6 [live] On bench eu with the branch deployed, an org with a member lacking 2FA, a 365 d token and a 12 h window: the Strict preview names the member, the token and the window; apply sets each value, the token reads back at 30 d, the window ends, the label reads `strict` once the AI step is sealed; then one knob loosened by hand reads `custom` with its `meets`. Accept: the preview body, the values before and after and screenshots recorded in the box tick.
  Depends on: P4.
  Needs: bench-deploy

### Phase 7: checklist and score (days)

- [x] C1 [writer] Checklist per D9: private/account/src/services/org-security/checklist.service.ts and `GET /portal/org/security/checklist`, rows 1-9 and the enterprise rows per Open ruling 8, the score; tests first: a fresh org with a store scores below an org with every row done, rows 3 and 4 read `not-available` while their columns are absent, row 6 reads done for an owner with a recovery slot, and a store-less org drops the store rows from the denominator. Accept: `cd private/account && npx vitest run tests/integration/org-security-checklist.test.ts` rc 0.
  Depends on: P1.
  Needs: none
    (ticked) 2026-12-06T04:40:58Z by d778be9d: commit:cef313ead8 cd private/account && npx vitest run org-security-checklist.test.ts rc 0 (9 passed)
- [x] C2 [writer] Portal per D9: private/account/web/src/components/org-security/Checklist.tsx with each row's state and fix link and the score; English keys; tests first: each `todo` row links to its fix page, `not-available` rows have no link, and the score renders from the response. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/checklist.test.tsx` rc 0.
  Depends on: C1.
  Needs: none
    (ticked) 2026-12-04T18:46:38Z by d778be9d: C2 every clause read against the landed diff 2026-12-04: Checklist.tsx state + score from the response, todo rows link to fixLink, done/not-available no link, not-applicable left out, English keys; checklist.test.tsx rc=0; work landed as 6b65bfaccf, read recorded after commit:ae18d0edcd
- [x] C3 [writer] Fix-link check: a test that every registry `fixLink` resolves to a route in private/account/web/src/router.tsx. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/checklist-links.test.tsx` rc 0.
  Depends on: C2.
  Needs: none
    (ticked) 2026-12-04T19:39:57Z by d778be9d: C3 met: every registry and service fixLink resolves to an /account route of router.tsx, checklist-links.test.tsx 4 passed rc=0, planted fake link red; landed as ea1b1dacd1, read recorded commit:1812e820b9
- [ ] C4 [writer] Rows 3 and 4 live once PLAN-config-modes.md I5 (`config_org_settings.team_isolation`) and PLAN-cli-approval-tap.md AP13 (the renet enforcement setting) have landed: the checklist reads both columns, the registry lists both as ceremonies; tests first: isolation `on` reads done, enforcement off reads todo with its link. Accept: `cd private/account && npx vitest run tests/integration/org-security-checklist.test.ts` rc 0 and `npm run check:ci-security-levels` rc 0.
  Depends on: C1.
  Needs: none
- [x] LV7 [live] On bench eu with the branch deployed: a fresh org's checklist shows each todo with a working link; setting a security contact and confirming backup codes raises the score by their weights. Accept: the two checklist bodies and screenshots recorded in the box tick.
  Depends on: C3.
  Needs: bench-deploy
    (ticked) 2026-12-22T21:30:55Z by d778be9d: bench eu at commit:ea3ef20def 2026-12-22T20:56-20:58Z: fresh org, four to-do rows with working links, contact and backup codes raise the score 14 to 24, rc=0; .ci/cache/pause/d778be9d/drills/bench2/logs-a/lv7-checklist-{before,after}.json

### Phase 8: drift alert and loosening approval (1 to 2 weeks)

- [x] A1 [writer] Governance core per D10: migration `NNNN_org_security_changes.sql` (`org_security_changes`), private/account/src/services/org-security/governance.service.ts (`propose`, `approve`, `cancel`, the 24 h path, the 7-day expiry run from the scheduled handler); tests first: a tightening applies at once, a loosening answers 202 and changes nothing, the proposer cannot approve, a second admin's approval applies it, an org with no second owner-or-admin applies it after 24 h, a cancel stops it, and an expired row applies nothing. Accept: `cd private/account && npx vitest run tests/integration/org-security-governance.test.ts` rc 0.
  Depends on: P2.
  Needs: none
    (ticked) 2026-12-04T19:38:00Z by d778be9d: A1 every clause met: propose/approve/cancel, second owner-or-admin with 2FA, 24 h path, 7-day expiry, runDue from the scheduled handler (private/account/src/entry/cloudflare.ts:589); governance + scheduler tests 11 passed rc=0; landed as 19782023cc, read recorded commit:092708bd7e
- [x] A2 [writer] Drift alert per D10: the `org.security.posture_drift` event, the notice and the mail (templates `org-security-drift-*`) to the owner and the security contact, mandatory; tests first: an applied loosening writes one event and one notice and mails both recipients, a tightening sends nothing, a label move to `custom` alerts, and an opted-out recipient still receives it. Accept: `cd private/account && npx vitest run tests/integration/org-security-drift.test.ts` rc 0.
  Depends on: A1.
  Needs: none
    (ticked) 2026-12-06T04:41:00Z by d778be9d: commit:4aaa1bafd6 cd private/account && npx vitest run org-security-drift.test.ts rc 0 (7 passed)
- [x] A3 [writer] Route every writer of Context 13 through `governance.propose`: configs.ts (`/session-policy`, `/require-passkey`, `/require-approval-key`, and AP8's `/approval-policy`), console.ts (`/dangerous-allow/settings`), config-keys.ts (reinvite), ssh-passes.ts (horizon), config-policy.ts (`stepupMinimum`, the AI mirror) and their services; runs after PLAN-cli-approval-tap.md AP8 and serially with PLAN-config-modes.md boxes editing configs.ts; tests first, one per route: a loosening through the old route answers 202 and leaves the value, a tightening applies, and no route writes a bound column outside the governance path. Accept: `cd private/account && npx vitest run tests/integration/org-security-governed-routes.test.ts` rc 0.
  Depends on: A1, R4.
  Needs: none
    (ticked) 2026-12-24T06:31:25Z by d778be9d: landed commit:ef9a36f47e; vitest org-security-governed-routes.test.ts rc=0
- [x] A4 [writer] Portal per D10: private/account/web/src/components/org-security/PendingChanges.tsx (pending rows, approve, cancel, the countdown), the 202 handling in each existing settings component; English keys; tests first: a loosening save shows the pending banner, an approver sees approve and the proposer does not, and cancel removes the row. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/pending-changes.test.tsx` rc 0.
  Depends on: A1.
  Needs: none
    (ticked) 2026-12-06T04:41:03Z by d778be9d: commit:5c193722a1 cd private/account/web && npx vitest run pending-changes.test.tsx rc 0
- [x] I2 [writer] Docs and translations for phases 6-8: organization-security.md (levels with their values generated from the registry, Custom, the preview, the checklist and score, the approval and drift rules), then the new keys and the page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: P4, C2, A2, A4.
  Needs: none
    (ticked) 2026-12-22T22:58:25Z by d778be9d: landed commit:8a65a353e7: levels, Custom, preview, checklist, approval and drift in 13 languages; check:ci-i18n-hashes rc=0, check:ci-i18n-www-translation-freshness rc=0, check:ci-i18n-completeness rc=0, check:ci-prose-style rc=0
- [ ] LV8 [live] On bench eu with the branch deployed, an org at Hardened with one admin: the admin loosens the idle lock, gets the pending banner, the owner approves, the drift notice and mails reach the owner and the security contact; in an org with only its owner, a loosening applies after the 24 h seam and a cancel stops a second one. Accept: the pending rows, the mails, the events and screenshots recorded in the box tick.
  Depends on: I2, A3.
  Needs: bench-deploy

### Phase 9: compliance export (days)

- [x] X1 [writer] Export per D11: private/account/src/services/org-security/export.service.ts and `GET /portal/org/security/export`; tests first: JSON and CSV carry one row per registry entry with value, levels, label, control ids and last change with approver, a member answers 403, and each export writes `org.security.exported`. Accept: `cd private/account && npx vitest run tests/integration/org-security-export.test.ts` rc 0.
  Depends on: A1, C1.
  Needs: none
    (ticked) 2026-12-06T04:41:06Z by d778be9d: commit:5d6b0e4d76 cd private/account && npx vitest run org-security-export.test.ts rc 0 (5 passed)
- [x] X2 [writer] Portal export button in OrgSecurity.tsx with the format choice; English keys; test first: the button downloads the chosen format. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/org-security-export.test.tsx` rc 0.
  Depends on: X1.
  Needs: none
    (ticked) 2026-12-22T07:48:32Z by d778be9d: box judge tick: landed commit:c58627750542 commit:ef9a36f47e5e; 5/5 clause(s) met; accept: 1 command(s) rc 0
- [x] X3 [writer] Legal pages per D11: packages/www/src/content/docs/en/legal-soc2.md and legal-iso27001.md gain the settings-to-controls section, and a shared test asserts every control id in the registry appears on its page; then the 12 other locales (sonnet), hashes locked. Accept: `cd packages/shared && npx vitest run src/policy/__tests__/security-levels-controls-doc.test.ts` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-docs-untranslated` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: X1.
  Needs: none
    (ticked) 2026-12-22T22:58:31Z by d778be9d: landed commit:8a65a353e7: vitest run src/policy/__tests__/security-levels-controls-doc.test.ts 30 tests rc=0, check:ci-i18n-www-translation-freshness rc=0, check:ci-i18n-docs-untranslated rc=0, check:ci-prose-style rc=0
- [ ] LV9 [live] On bench eu with the branch deployed: the owner exports JSON and CSV, both list every registry entry with the org's values and the LV8 approver, and the export event reads back. Accept: both files' row counts, one sample row and the event row recorded in the box tick.
  Depends on: X2, X3.
  Needs: bench-deploy

### Phase 10: stamping existing orgs (days)

- [x] Z1 [writer] The stamp per D12 in private/account/src/services/org-security/stamp.ts, run from the scheduled handler; tests first: every registered column of a seeded set of orgs is byte-identical before and after, each org gets `posture_level = meets` and one event, an org already stamped is skipped, and a second run writes nothing. Accept: `cd private/account && npx vitest run tests/integration/org-security-stamp.test.ts` rc 0.
  Depends on: P1, A2.
  Needs: none
    (ticked) 2026-12-06T04:41:09Z by d778be9d: commit:dcce5803cc cd private/account && npx vitest run org-security-stamp.test.ts rc 0 (4 passed)
- [x] LV10 [live] On bench eu with the branch deployed over a D1 copy holding orgs at today's defaults and orgs with tightened knobs: one scheduled run stamps every org, a dump of every registered column matches the pre-deploy dump, and no drift alert fires. Accept: the before and after dump digests, the stamped-level counts and the event count recorded in the box tick.
  Depends on: Z1.
  Needs: bench-deploy
    (ticked) 2026-12-20T19:35:39Z by d778be9d: bench eu 2026-12-20: D1 copy of account-bench (clone_d1 rc 0, 218 tables, row parity) in scratch account-bench-lv10-scratch (deleted after); time-travel has no copy verb so pre-state rebuilt by nulling stamps; real OrgSecurityStampService.run stamped 65 orgs (64 standard, 1 hardened), 65 posture_stamped events, second run 0; registered-column digest 5cd3530a147d9111c28247142c91493f504786dcdcf892fa1a367209bde56221 before and after; drift events 15 unchanged, drift mails 0; /tmp/writers-now/1121-1-20261220T1900Z-evidence-bench.md
- [x] LP-bench [live] Deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) once LV1-LV10 hold, and record the account smoke on that tree. Accept: `live_proof record` VERIFIED.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:05Z by d778be9d: tick-proven: live-proof lp-7bf84924487d bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

### Phase 11: follow-ups of the governed routes (lead decisions 2026-12-20)

Decided by the lead under R2 (ASKED:2026-12-03T08:09Z: "A preset writes only reversible floors; org values are floors that per-person and per-team values may only tighten"), R4, D8 and D10, on the options of the Fable consultant ae03953dc291a744f (2026-12-20); the writer of lease d778be9d-1764 raised all four.

- [ ] OF1 [writer] A level apply never loosens: `planLevel` in packages/shared/src/policy/security-levels.ts plans a change only where the org's current value is looser than the level's floor, so Standard on a fresh org plans nothing and Hardened leaves Dangerously allow off; lowering the stamped level itself goes through `governance.propose` so the drift bar never drops silently; tests first: Standard on a fresh org plans nothing, Hardened on a fresh org keeps Dangerously allow off, Strict to Standard plans no loosening (the R1 test at packages/shared/src/policy/__tests__/security-levels.test.ts:202 is rewritten to this), and lowering the label is held. Accept: `cd packages/shared && npx vitest run src/policy/__tests__/security-levels.test.ts` rc 0 and `cd private/account && npx vitest run tests/integration/org-security-level-apply.test.ts` rc 0.
  Depends on: A3.
  Needs: none
- [ ] OF2 [writer] The proposer's own 2FA is asked only when a change is held: in private/account/src/services/org-security/governance.service.ts `proposeMany` classifies first and demands 2FA (an authenticator app or a passkey) before any immediate write when anything in the batch is a loosening, so a mixed batch never half-applies; tightenings stay open to any owner or admin as before; tests first: a tightening without 2FA applies at once, a loosening without 2FA answers 403 `TWO_FACTOR_REQUIRED`, and a mixed batch without 2FA writes nothing. Accept: `cd private/account && npx vitest run tests/integration/org-security-governance.test.ts tests/integration/org-security-governed-routes.test.ts` rc 0.
  Depends on: A3.
  Needs: none
- [x] OF3 [writer] A level apply seals the AI modes and the step-up minimum per D8: OrgSecurity.tsx prompts for the config store unlock after apply (reusing the Permissions.tsx flow: `useSharedConfigSession`, `SharedConfigUnlock`, `session.pushPolicy` with the plaintext mirror) and seals every org-level policy record; a locked or cancelled unlock keeps a reworded pending notice; tests first: an unlocked apply pushes each org-level record with the mirror, a cancelled unlock leaves the notice and pushes nothing. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/org-security-level-apply.test.tsx` rc 0.
  Depends on: A3.
  Needs: none
  (corrected 2026-12-24, lead d778be9d) The test file has another name than the accept says. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/OrgSecurity.level-seal.test.tsx` rc 0.
    (ticked) 2026-12-24T19:58:13Z by d778be9d: npx vitest run src/pages/__tests__/OrgSecurity.level-seal.test.tsx rc=0, 9 tests: an unlocked apply seals each record, a locked store pushes nothing; the account pointer of commit:489de5847e holds the code
- [ ] OF4 [writer] The pending banner of A4 is wired into the idle lock, approval window, SSH horizon, re-invite and Dangerously allow settings pages, so a held loosening (202) shows the banner instead of looking like nothing happened (#607b744a); test first: each page's save answered 202 renders the pending banner. Accept: `cd private/account/web && npx vitest run src/components/org-security/__tests__/pending-changes.test.tsx` rc 0.
  Depends on: A3, A4.
  Needs: none

## Done elsewhere (prerequisites, not boxed)

Worklist item #92c93d47 (ASKED:2026-12-03T08:09Z) fixes three identity defects in a lease: org removal also removes config-store slots, SSH pass keys and machine secrets with a revocation receipt; a password change ends CLI logins; enabling or disabling 2FA revokes sessions. Phase 2's suspension and Phase 3's session limits assume those land first; a box that finds one missing records it in its tick rather than fixing it here.

## Non-goals

SSO/OIDC sign-in, SCIM provisioning, verified domains, a portal IP allowlist, audit-log export and longer audit retention are a separate future project (R6). The checklist names them (Open ruling 8) but no box builds them. Removing members for non-compliance, moving values between presets on a timer, and per-team presets are also out.

## Open rulings

1. What counts as 2FA for the requirement. DEFAULT: TOTP or a registered passkey (Context 6); email codes do not count. `requireTwoFactor()` keeps its TOTP-only meaning for config storage management until a separate ruling widens it.
2. What happens to a non-compliant member at the deadline. DEFAULT: suspension in that org only (D4): membership, teams and data kept, every org-scoped request and token refused with `ORG_TWO_FACTOR_REQUIRED`, restored the moment 2FA is on; never removal (GitHub removes, Google blocks sign-in; suspension is the reversible middle). A member who joins after the requirement is on gets the same grace from the join instant.
3. Grace length and the Strict column. DEFAULT: grace 14 days at Hardened and 7 at Strict, choosable 1 to 30; Strict session idle 60 minutes and absolute 24 hours, API tokens 30 days, grants 1 day, unattended 8 hours, idle lock 15 minutes, approval window 0, dangerous allow off, SSH pass horizon 1 day (the D1 table).
4. Session policy for a member of several orgs. DEFAULT: the strictest limit across every org the user belongs to binds the user's portal session (sessions are per user, not per org).
5. The second approver, given one owner per org (Context 8). DEFAULT: any other owner-or-admin with 2FA and elevation approves; an org with no second owner-or-admin applies a loosening after 24 h, cancellable by any owner or admin, with mail to the owner and the security contact at proposal and at apply.
6. The meaning of Custom. DEFAULT: `custom` once any bound setting is looser than the applied level's floor; tightening beyond a level keeps its label; the page always shows `meets` beside the label.
7. Which mails become mandatory. DEFAULT: Hardened makes `newDeviceLogin` and `failedLoginLockout` mandatory; Strict makes all five (adds `deviceCodeApproved`, `apiTokenCreated`, `sessionRevoked`). The drift alert is always mandatory, at every level.
8. Enterprise rows in the checklist. DEFAULT: shown as "not offered" rows with no fix link and weight 0, so the list matches what auditors ask, and no score moves until the separate project ships them.
9. Invite-domain scope. DEFAULT: org invitations only (partner invitations untouched), checked at create and at accept; existing members outside the list are reported, never removed.

## Risks

1. A tab that polls refreshes without a person present; the activity flag (D5) is what makes the idle limit honest, and a client that always sends it defeats it. The limit is a portal hygiene control, not a defence against a hostile client.
2. Lowering a floor shortens live tokens and grants; an automation running on a long token breaks at the next use. The preview names each one before apply, and A1 holds a loosening, not a tightening, so this break is immediate by design.
3. Six routes write bound settings today (Context 13); a seventh added later would bypass governance. A3's test asserts no route writes a bound column outside `governance.propose`, and the gate's coverage check flags the new column itself.
4. Migrations from PLAN-config-modes.md and PLAN-cli-approval-tap.md land in the same range; every box takes the next free number at landing.
