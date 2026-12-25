---
title: Single Sign-On and Linked Accounts
description: Sign in with Google, GitHub, Microsoft or GitLab, link those accounts to one Rediacc account, and how sessions stay bound to one organization.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: en
proofs:
  - id: github-min-age
    ref: private/account/src/services/identity/providers/github.ts#GITHUB_MIN_ACCOUNT_AGE_DAYS
    hash: 5b0e3332b6e2
  - id: identity-route
    ref: private/account/src/routes/identity.ts#identityRoute
    hash: 646bacae6dbb
  - id: local-factor-refusal
    ref: private/account/src/middleware/local-factor.ts#localFactorRefusal
    hash: 270008af8241
  - id: social-session-hours
    ref: private/account/src/services/session.service.ts#SSO_SESSION_MAX_HOURS
    hash: 88c9a7f40d99
  - id: org-gate
    ref: private/account/src/middleware/org-gate.ts#orgGate
    hash: 6e952bccac54
---

# Single Sign-On and Linked Accounts

Social sign-in lets a person reach the portal with an existing Google, GitHub, Microsoft or GitLab account. It is available on every plan. A provider appears on the login page only when the server has it configured.

## Social sign-in
<!-- proof: identity-route, github-min-age -->

1. Choose **Continue with** a provider on the login page.
2. The provider asks for consent and returns to Rediacc.
3. A short confirmation page at **/account/sso/continue** finishes the sign-in.

Each provider must vouch for the email address, and a provider account that cannot is refused:

- **Google.** The email must be verified.
- **GitHub.** The account needs a verified primary email and must be at least 7 days old.
- **Microsoft.** Personal and work accounts are accepted. An account is identified by its tenant and object id, so the same person in two tenants counts as two accounts.
- **GitLab.** The email must be confirmed on gitlab.com.

An account is identified by the provider's stable id and never by its email, so changing the email at the provider does not change which Rediacc account it opens.

## Linking to an existing account
<!-- proof: identity-route -->

When the provider's email matches an existing Rediacc account, nothing links automatically. The link completes only after one of these:

- The browser already holds a session of that account.
- A 6-digit code sent to the account's email address is entered.

An email with no account creates one where sign-up is open, with the email marked as proven. No account is created from a [closed country](/en/docs/installation#closed-countries). In a country where an account is for work use only, a social sign-in creates no account: the first sign-up needs an email address and a confirmation of the work use. On an instance in company mode, sign-up is closed and social sign-in stays off until the owner enables it.

**Settings** lists the linked accounts. Unlinking ends every session that signed in through that provider. The only remaining way in cannot be unlinked, so a password or another provider comes first.

## The credential lock
<!-- proof: local-factor-refusal, social-session-hours -->

A session that started with a social account is not a credential session. A request to change a password, register a passkey, set up or disable two-factor authentication, change the email, touch recovery material or unlink an account is refused with 403 `LOCAL_FACTOR_REQUIRED` until the session proves a local factor. A fresh authenticator code or passkey check on the same session lifts the lock for 10 minutes. A magic link or a password does not count, and another session's proof admits nothing.

Social sessions also end 12 hours after sign-in, whatever their activity.

## Organization-bound sessions
<!-- proof: org-gate -->

Every session belongs to one organization, chosen at sign-in. With several organizations and none named, the session binds to the one used last.

- A request naming another organization answers 403 `ORG_SESSION_MISMATCH`, and the portal locks any unlocked config store.
- Choosing another organization in the workspace menu of the portal opens a new session bound to the target and ends the old one. A social session cannot switch, and an organization that requires its own sign-in answers 403 `SSO_REQUIRED` with its login URL.
- A session the server revoked answers 401 `SESSION_REBIND`. Sessions created before this binding existed sign in once more.

The CLI turns these answers into plain messages. After one, `rdc auth login` signs in again, or the login URL in the message is used, and the command is repeated.
