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
    hash: 1a90f1f3cfef
  - id: grace-state
    ref: private/account/src/middleware/require-org-2fa.ts#orgTwoFactorState
    hash: aae523f5fa47
  - id: enforce-suspension
    ref: private/account/src/middleware/require-org-2fa.ts#enforceOrgTwoFactor
    hash: 68659ce3cd2e
  - id: reminder-stage
    ref: private/account/src/services/org-security/two-factor-reminders.ts#dueStage
    hash: 39c1e4e2e9c7
---

# Organization Security

The Org security page of the portal sets protections that apply to every member of an organization. This page covers the two-factor status of members and the organization-wide two-factor requirement.

## Member two-factor status
<!-- proof: member-two-factor -->

Owners and admins see a 2FA column on the Team page. Each member shows TOTP, Passkey or None, and the Without 2FA filter lists only the members who have neither. A member who is not an owner or admin does not see the column, and the members request omits the field.

A passkey bound to any config identity of the member counts as two-factor, the same as an authenticator app.

## Backup codes
<!-- proof: member-two-factor -->

After two-factor setup shows the backup codes, a Codes saved button records that the member stored them. The confirmation is cleared when the codes are regenerated. The security checklist has a Backup codes are saved row that follows the confirmation. See [Account Security & API](/en/docs/account-security).

## Require two-factor
<!-- proof: require-route -->

An owner or admin turns on Require two-factor authentication on the Org security page. The change needs three things:

- The actor has two-factor enabled. Without it, the request is refused.
- An elevated session.
- A grace period of 1 to 30 days, 14 by default. Changing the grace later does not move a running deadline.

Enabling sets the deadline to the moment of enabling plus the grace period, and the page shows that date before the change is confirmed. An organization that never changed the setting has the requirement off.

Each change writes an `org.security.setting_changed` event with the old and the new value.

## Grace and suspension
<!-- proof: grace-state -->

Each member without two-factor is in one of three states:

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
