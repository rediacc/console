---
title: Account Management
description: Organizations, members, roles and teams in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: en
---

# Account Management

Registering an account creates an organization automatically. The organization is the top-level container for machines, repositories, subscriptions and the people invited to work on them. There is exactly one organization per account, and every team and resource belongs to it. Plans, billing and licensing are covered in [Subscription & Licensing](/en/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizations

Each organization has a unique name, which defaults to the owner's email, a subscription and a default team that every member joins automatically. New accounts start a 14-day trial. The data region chosen at sign-up is permanent, and the region badge in the portal shows it. See [Data Regions](/en/docs/data-regions). Accounts on the Edge channel show an Edge badge in the sidebar. See [Release Channels](/en/docs/release-channels).

## Members and roles

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Role | Capabilities |
|---|---|
| Owner | Full control: billing, ownership transfer, all members and teams |
| Admin | Invite and remove members, manage teams, revoke API tokens |
| Member | View organization data, create API tokens, use assigned teams |

Only the owner manages billing: starting a plan, changing the payment method, upgrading or cancelling. Cancelling drops the account to the free Community plan.

### Invite a member

1. Open **Organization > Members** in the portal.
2. Select **Invite** and enter the work email.
3. Send the invitation. It stays pending until accepted.

Pending invitations count toward the user limit of the plan. Removing a member revokes their API tokens and config storage tokens at once.

## Teams

Teams scope resources inside an organization. Every organization starts with a default team.

![Team Structure](/img/account-team-structure.svg)

| Team role | Capabilities |
|---|---|
| Team Admin | Add and remove members of the team |
| Member | Use the resources of the team |

Organization owners and admins can reach every team without being members.

## Related

- [Account Security & API](/en/docs/account-security)
- [Subscription & Licensing](/en/docs/subscription-licensing)
- [Delegation certificates](/en/docs/license-chain-delegation)
- [Portal Notices and Email Notifications](/en/docs/portal-notifications)
