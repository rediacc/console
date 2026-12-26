---
title: Account Security & API
description: Sign-in methods, API tokens, sessions, the permission model and CLI authentication.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: en
---

# Account Security & API

Rediacc authenticates people in the portal, scripts and agents through API tokens, and the CLI through a device code flow. Three permission layers decide what each of them can do.

## Sign-in methods

![Auth Flow](/img/account-auth-flow.svg)

- **Password.** Email and password.
- **Magic link.** A passwordless link by email, valid for 15 minutes.
- **Two-factor authentication.** An authenticator app (TOTP) with backup codes. With 2FA on, sign-in needs the password or magic link and a 6-digit code.
- **Linked accounts.** A Google, GitHub, Microsoft or GitLab account linked in **Settings** signs in without a password. A session that started this way must prove a local factor, such as an authenticator code, before it changes credentials. See [Single Sign-On and Linked Accounts](/en/docs/single-sign-on).

Manage the profile, password and 2FA in [Activity, sessions and settings](/en/docs/account-security-activity).

After two-factor setup shows the backup codes, the `I've saved my codes` button records that they are stored. The **Confirm backup codes** button in the account settings does the same later. Regenerating the codes clears the confirmation, and the security checklist row Backup codes are saved follows it. Organization owners and admins see the two-factor status of members in [Organization Security](/en/docs/organization-security).

## API tokens

API tokens authenticate machine-to-machine operations such as license activation and status checks.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Open **Tokens** in the portal and select **+ Create Token**.
2. Choose the scopes and, optionally, a team.
3. Copy the token. The value is shown once.

A token is bound to the IP address of its first request, can be restricted to one team and is revoked when its creator leaves the organization.

### When the IP address changes

A token is refused from any address other than its own, for example after an ISP assigns a new one.

- **Interactive terminal with 2FA on.** The CLI asks for the 6-digit code, moves the token to the new address and repeats the command. Backup codes are not accepted for a move.
- **Scripts and CI.** The command fails and names two fixes: run any `rdc` command once in an interactive terminal, such as `rdc auth status`, and enter the code, or run `rdc auth login`.
- **2FA off.** The token cannot move. `rdc auth login` issues a new one.
- **Wrong codes.** 5 wrong codes within 15 minutes lock the move, first for 5 minutes and then twice as long each time, up to 1 hour. After 4 locks the token cannot move until the next `rdc auth login`.

Each move appears in the portal activity log with the old and new address.

## Sign in the CLI

```bash
rdc auth login
```

The command prints a code and an address such as `/account/authorize`. Approving the code in a browser completes the login, which also works on headless machines. For automation, pass a token with `rdc auth login --token -` or set `REDIACC_TOKEN`.

[Config Storage](/en/docs/config-storage) uses a separate approval that is bound to the signed-in account and expires after 10 minutes. The [Security Model](/en/docs/security-model) explains who can see what.

## Sessions

| Session | Lifetime | Renewal |
|---|---|---|
| Access | 15 minutes | Automatic through the refresh session |
| Refresh | 7 days | Rotated on each use |
| Elevated | 10 minutes | Requires re-authentication |

Elevated sessions guard sensitive actions: password and email changes, 2FA setup, ownership transfers and destructive admin actions.

## Permission layers

![Permission Flow](/img/account-permission-flow.svg)

1. **System role.** Access to system administration.
2. **Organization role.** Owner, admin or member.
3. **Team role.** Team admin or member. Organization owners and admins skip team checks.

A request to a team resource must pass every layer that applies.

## AI agents

`rdc` classifies each invocation as human or agent from environment signals and process ancestry. Agents get a reduced permission set, and every decision is written to the CLI's local audit log, a file on the machine where `rdc` runs. Check the log with `rdc config audit verify`. The full matrix is in [AI Agent Safety & Guardrails](/en/docs/ai-agents-safety).

## Related

- [Account Management](/en/docs/account-management)
- [Activity, sessions and settings](/en/docs/account-security-activity)
- [Single Sign-On and Linked Accounts](/en/docs/single-sign-on)
- [Security Model](/en/docs/security-model)
- [Release Channels](/en/docs/release-channels)
