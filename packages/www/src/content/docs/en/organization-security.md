---
title: Organization Security
description: See which members have two-factor authentication, require it for the whole organization, and restore a suspended member.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: en
proofs:
  - id: member-two-factor
    ref: private/account/src/services/org.service.ts#twoFactorOf
    hash: 3907d3c6b833
  - id: require-route
    ref: private/account/src/routes/org-security.ts#orgSecurityRoute
    hash: bab593d03ad3
  - id: grace-state
    ref: private/account/src/middleware/require-org-2fa.ts#orgTwoFactorState
    hash: aae523f5fa47
  - id: enforce-suspension
    ref: private/account/src/middleware/require-org-2fa.ts#enforceOrgTwoFactor
    hash: 68659ce3cd2e
  - id: reminder-stage
    ref: private/account/src/services/org-security/two-factor-reminders.ts#dueStage
    hash: 39c1e4e2e9c7
  - id: session-policy
    ref: private/account/src/services/org-security/session-policy.ts#effectiveSessionPolicy
    hash: 17d18f5ed6ed
  - id: session-expiry
    ref: private/account/src/services/session.service.ts#sessionExpiry
    hash: 20ee55bb9b23
  - id: token-floor
    ref: private/account/src/services/org-security/token-floor.ts#enforceTokenFloor
    hash: 506682925b4e
  - id: token-shorten
    ref: private/account/src/services/org-security/token-floor.ts#shortenOrgTokens
    hash: 28def5bf3b12
  - id: grant-shorten
    ref: private/account/src/services/agent-grant.service.ts#shortenOrgAgentGrants
    hash: 0fc153cec99c
  - id: unattended-floor
    ref: private/account/src/services/unattended/window.service.ts#UnattendedWindowService.applyOrgMaxHours
    hash: 8c8eb0f71189
  - id: invite-domains
    ref: private/account/src/services/org.service.ts#OrgService.assertInviteDomainAllowed
    hash: eeb2fe01a456
  - id: mandatory-mails
    ref: private/account/src/services/communication.service.ts#CommunicationService.mandatoryLocks
    hash: 2bcd90dba23e
  - id: levels-registry
    ref: packages/shared/src/policy/security-levels.ts#SECURITY_SETTINGS
    hash: '405956a8ac3c'
  - id: posture
    ref: packages/shared/src/policy/security-levels.ts#computePosture
    hash: 0e144ed8bdb7
  - id: plan-level
    ref: packages/shared/src/policy/security-levels.ts#planLevel
    hash: 4ebb31629b70
  - id: level-apply
    ref: private/account/src/services/org-security/level-plan.service.ts#OrgSecurityLevelPlanService.apply
    hash: 8c36d3ad940a
  - id: checklist
    ref: private/account/src/services/org-security/checklist.service.ts#OrgSecurityChecklistService
    hash: 1e07ea725b74
  - id: governance
    ref: private/account/src/services/org-security/governance.service.ts#OrgSecurityGovernanceService.proposeMany
    hash: '60d0fee3e714'
  - id: drift
    ref: private/account/src/services/org-security/drift.service.ts#OrgSecurityDriftService.alert
    hash: '35681e243811'
  - id: export
    ref: private/account/src/services/org-security/export.service.ts#OrgSecurityExportService
    hash: b8a031888223
---

# Organization Security

The Org security page of the portal sets protections that apply to every member of an organization. This page covers the two-factor status of members, the organization-wide two-factor requirement, the limits on portal sessions, tokens, agent grants and unattended windows, the invite domains, the mandatory security mails, the three security levels, the checklist, held changes and the compliance export.

## Member two-factor status
<!-- proof: member-two-factor -->

Owners and admins see a 2FA column on the Members page. Each member shows TOTP, Passkey or None, and the Without 2FA filter lists only the members who have neither. A member who is not an owner or admin does not see the column, and the members request omits the field.

A passkey bound to any config identity of the member counts as two-factor, the same as an authenticator app.

## Backup codes
<!-- proof: member-two-factor -->

After two-factor setup shows the backup codes, the `I've saved my codes` button records that the member stored them. The confirmation is cleared when the codes are regenerated. The security checklist has a Backup codes are saved row that follows the confirmation. See [Account Security & API](/en/docs/account-security).

## Require two-factor
<!-- proof: require-route -->

An owner or admin turns on Require two-factor authentication on the Org security page, or confirms it with a passkey on a card in the [assistant chat](/en/docs/ai-console#portal-settings-in-the-chat). The change needs three things:

- The actor has two-factor enabled. Without it, the request is refused.
- An elevated session.
- A grace period of 1 to 30 days, 14 by default. Changing the grace later does not move a running deadline.

Enabling sets the deadline to the moment of enabling plus the grace period, and the page shows that date before the change is confirmed. An organization that never changed the setting has the requirement off.

Each change writes an `org.security.setting_changed` event with the old and the new value. Turning the requirement on, or shortening the grace, applies at once; turning it off or lengthening the grace loosens the organization, so the change is held for approval (see [Held changes](#held-changes)).

## Grace and suspension
<!-- proof: grace-state -->

While the requirement is on, each member is in one of three states:

| State | Meaning |
|---|---|
| Compliant | Has TOTP or a passkey, or is an owner. |
| Grace | Has neither, and the deadline has not passed. |
| Suspended | Has neither, and the deadline has passed. |

A member who joins after the requirement is on gets the full grace period from the day of joining. Owners are never suspended.

Suspension applies to that one organization. Membership, teams and data are kept, and the same person keeps full access in organizations that do not require two-factor. A suspended member is refused with `ORG_TWO_FACTOR_REQUIRED` on every request for the organization: portal pages, configs, API tokens and agent grants. Signing in, account settings, two-factor setup, the organization list, switching organization and leaving the organization stay available.

In the portal, a suspended member sees a setup screen linking to account settings. In the CLI, the command stops with a line naming the organization and the setup URL.

## Reminder mails
<!-- proof: reminder-stage -->

Members without two-factor receive a mail when the requirement is enabled and again 7, 3 and 1 days before the deadline. A grace of 7 days or less skips the mail at enable and the reminders that would fall before it: the first mail is the one for the window the enable falls in, the 7-day reminder with a grace of 4 to 7 days, the 3-day reminder with 2 to 3 days and the 1-day reminder with 1 day. One suspension notice follows the deadline. Owners and admins receive one digest at the deadline naming the suspended members. Each mail is sent once.

## Restore access
<!-- proof: enforce-suspension -->

A suspended member enables TOTP or adds a passkey in account settings. Access returns on the next request, without signing in again. Tokens and agent grants of that member work again at the same moment.

An owner of an organization that requires two-factor cannot disable their own. Turn the requirement off first.

Turning the requirement off clears the deadline.

## Session limits
<!-- proof: session-policy, session-expiry -->

The Portal session limits card bounds how long a portal session lives:

- **Idle timeout.** 15 to 10,080 minutes without a key press or pointer move. Background polling of an open tab does not count as activity.
- **Session lifetime.** 1 to 8,760 hours after sign-in, active or not.

Both limits are off by default, and an empty field turns one off. A member of several organizations is bound by the strictest limit across all of them.

The portal renews its session at most 15 minutes apart, and each renewal checks both limits. A session past a limit ends, the sign-in page names the reason (idle or lifetime), and an `auth.session.expired` event is written. CLI logins are API tokens, so the token limit below binds them instead.

## Token, grant and unattended limits
<!-- proof: token-floor, token-shorten, grant-shorten, unattended-floor -->

The Token, grant and unattended limits card sets the longest each credential may last in the organization:

| Limit | Range | Default |
|---|---|---|
| API token maximum | 1 to 365 days | 365 days |
| Every API token must expire | on or off | off |
| Agent grant maximum | 1 to 30 days | 30 days |
| Unattended window maximum | 0 to 24 hours, 0 is off | 24 hours |

A request beyond a limit is refused with `ORG_TTL_FLOOR`, which names the maximum: an API token that lasts too long, a token with no expiry while expiry is required, an agent grant that lasts too long, or an unattended window longer than the maximum. A new agent grant lasts 7 days, or the maximum when that is shorter. A maximum of 0 hours refuses every unattended window. A CLI login token ends at the API token maximum at the latest.

Lowering a limit also shortens what was already issued. Each longer API token and agent grant ends at the new maximum from now, and an open unattended window ends at its start plus the new maximum. Requiring expiry gives each token with none an end at the maximum from now. Nothing is ever lengthened.

## Invite domains
<!-- proof: invite-domains -->

The Invite domains card limits who can join. With a list set, an invitation to an address outside it is refused, and so is accepting an invitation with such an address, both with `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` admits addresses at example.com only.
- `*.example.com` admits subdomains such as `eu.example.com`, but neither example.com itself nor a lookalike such as `example.com.evil.io`.
- The comparison ignores case.

An empty list admits any domain, which is the default. Existing members outside the list stay members, and partner invitations are not checked.

## Mandatory security mails
<!-- proof: mandatory-mails -->

Five security mails are optional for each user: new device sign-in, device code approved, API token created, failed sign-in lockout and session revoked. An organization can make any of them mandatory. A member who opted out still receives a mandatory mail, and the Notifications page shows its switch locked with the name of the organization that requires it. A user in no such organization keeps their own choice.

## Security levels
<!-- proof: levels-registry -->

The Security level card offers three presets. Standard is what an organization has before it changes anything, except for the two-factor grace, which starts at 14 days. Hardened and Strict each set a stricter floor for the settings below. Values are shown as the compliance export writes them: `off` is no limit, `none` is an empty list, and `≤ 60` is a cap in minutes.

| Setting | Export key | Standard | Hardened | Strict |
|---|---|---|---|---|
| Require two-factor | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Two-factor grace (days) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Session idle timeout (minutes) | `session.idleMinutes` | `off` | `720` | `60` |
| Session lifetime (hours) | `session.absoluteHours` | `off` | `168` | `24` |
| API token maximum (days) | `token.apiMaxDays` | `365` | `90` | `30` |
| API tokens must expire | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Agent grant maximum (days) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Unattended window maximum (hours) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Mandatory security mails | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Store idle lock maximum (minutes) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Approval window maximum (minutes) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Dangerously allow | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Reinvite after key change | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Step-up minimum | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| AI modes disabled | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH pass horizon (days) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Repository takeover by another organization | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Repository takeover sets how another paid organization may take over a repository that is bound to this one: with a proof of the repository key and then 7 or 30 days to object, or only with the approval of an owner or support. Taking over with a proof is not available yet, so at every level a transfer needs that approval today.

The Hardened and Strict levels also make some security mails mandatory. The settings of the config store apply only to an organization that has one. A preset never touches the protections of the checklist, such as the passkey requirement or the security contact.

## Custom and meets
<!-- proof: posture -->

The card shows the current label and what the organization meets. Meets is the highest level whose every floor the current values hold. The label is the applied level while each floor of it holds. A setting changed to a value looser than the applied level's floor turns the label to Custom, and tightening a setting past a level keeps the label. Under Custom, each setting can be changed on its own.

An organization that never applied a level is stamped once with the level it meets; nothing it set changes.

## Preview and apply
<!-- proof: plan-level, level-apply -->

Choosing a level shows a preview before anything changes: each setting that moves, with its old and new value, and the impact:

- members without two-factor and the grace they get;
- sessions that end at their next renewal, and their members;
- API tokens and agent grants that are shortened, and unattended windows that end;
- members whose opted-out mails become mandatory;
- member idle-lock choices that are clamped.

Confirming applies exactly the previewed plan and needs an elevated session. If a value changed since the preview, the apply is refused with `LEVEL_PREVIEW_STALE`, and a new preview is needed. Each setting the plan tightens applies at once; the settings it loosens wait together as one held change. The step-up minimum and the AI mode list belong to the sealed config policy, which the server cannot write, so the apply leaves them pending until they are saved from an unlocked config store. The level is recorded only when all of it is applied: while a step is pending or a change is held, the label keeps following the level recorded before (see [Custom and meets](#custom-and-meets)), and applying the level again once that part has landed records it.

## Security checklist
<!-- proof: checklist -->

The Security checklist card lists the protections a preset never sets, each with a state and, while it is open, a fix link:

- a passkey required to unlock the config store;
- a separate approval key;
- team isolation and its enforcement on the machine;
- a security contact;
- owner recovery: a second owner or admin, or a recovery kit slot held by the owner;
- backup codes saved by the owner and every admin who uses an authenticator app;
- two-factor for every owner and admin;
- invite domains set.

A row is done, to do, not available yet (a protection that Rediacc does not offer so far, such as an IP allowlist or an audit export) or not applicable (a config store row in an organization with no config store, or team isolation in an organization that never moved to it, since the move is not available in this version). [Single sign-on](/en/docs/single-sign-on), SCIM and verified domains are optional: each is done once in use, not applicable before, and does not change the score. The score is the met weight over the applicable weight, out of 100, across the rows and every level setting; a level setting counts as met at Hardened's floor or stricter.

## Held changes
<!-- proof: governance -->

A change that loosens a level setting does not apply at once, whichever page makes it: the org settings, the config store session, approval and SSH pass settings, Dangerously allow, the re-invite switch, the policy record or a level apply. Two kinds of settings without a level are held in the same way: the switch against deletes by connected AIs, and the limits on who can reach the apps. The answer is HTTP 202 with the values unchanged, and the Pending security changes card lists the change.

- A second owner or admin, not the one who proposed it, approves it with two-factor and an elevated session, and it applies at once.
- An organization with no second owner or admin applies it after 24 hours, unless an owner or admin cancels it first.
- A held change expires after 7 days and applies nothing.

A tightening applies at once. The passkey requirement, the separate approval key and the invite domains apply at once either way. Proposing any change needs the proposer's own two-factor.

## Drift alerts
<!-- proof: drift -->

When a loosening applies, or the label moves to Custom, an `org.security.posture_drift` event records the old and new label, the settings, the actor and the approver. Every owner gets a notice, and every owner and the security contact get a mail. The alert is mandatory: no notification preference turns it off.

## Compliance export
<!-- proof: export -->

The Compliance export card downloads a JSON or CSV file for owners and admins: one row per setting with its current value, its value at each level, the label and meets, the SOC 2 and ISO 27001 controls and the last change with its actor and approver, then the checklist rows and the score. Each download writes an `org.security.exported` event. The [SOC 2](/en/docs/legal-soc2) and [ISO 27001](/en/docs/legal-iso27001) pages map each export key to its controls.
