---
title: Single Sign-On and Linked Accounts
description: Sign in with Google, GitHub, Microsoft or GitLab, through an organization's own OpenID Connect provider, or through SAML or LDAP on a self-hosted server. Also covers linked accounts and how sessions stay bound to one organization.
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
  - id: saml-service
    ref: private/account/src/services/identity/saml.service.ts#SamlService
    hash: 047bd93fe178
  - id: ldap-service
    ref: private/account/src/services/identity/ldap.service.ts#LdapService
    hash: 1509a7c23bc4
  - id: ldap-route
    ref: private/account/src/routes/ldap.ts#ldapRoute
    hash: 84bc600dac02
  - id: deployment-scope
    ref: private/account/src/services/identity/deployment-scope.ts#ofThisDeployment
    hash: e9c4fa2c686b
  - id: org-connection
    ref: private/account/src/routes/org-identity.ts#orgIdentityRoute
    hash: 'd92e2eb2b7bd'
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
- Choosing another organization in the workspace menu of the portal opens a new session bound to the target and ends the old one. A session that started with a social account switches the same way. A session from an organization's single sign-on cannot switch, and an organization that requires its own sign-in answers 403 `SSO_REQUIRED` with its login URL.
- A session the server revoked answers 401 `SESSION_REBIND`. Sessions created before this binding existed sign in once more.

The CLI turns these answers into plain messages. After one, `rdc auth login` signs in again, or the login URL in the message is used, and the command is repeated.

## Single sign-on of an organization
<!-- proof: org-connection -->

On the Rediacc cloud, an organization can sign its people in through its own OpenID Connect provider. Single sign-on is part of the plans from Professional up.

1. An owner or admin opens **Single sign-on** in the portal and enters the issuer, the client ID and the client secret of the provider.
2. The login URL name on the same page sets the address where people sign in, `/account/login/<name>`.

The page also verifies the domains of the organization through a TXT record. SCIM, on the plans from Business up, lets the identity provider add and remove members. Its tokens are made through the API, since the portal has no page for them yet.

## SAML and LDAP on a self-hosted server
<!-- proof: saml-service, ldap-service, ldap-route -->

A [self-hosted server](/en/docs/on-premise) can sign people in through the company's own SAML provider or LDAP directory. The Rediacc cloud offers neither, and a self-hosted server offers no social sign-in. Single sign-on is part of the plans from Professional up.

The server reads the settings for both from its environment variables. If only some of the required variables are set, the server does not start, and the log names what is missing. The compose file from `rdc server install` does not pass these variables on, so each one in use is added to the `environment` list of its `web` service.

**SAML** needs `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` and `PUBLIC_SITE_URL`. The login page then shows a button that leads to the provider. The provider is set up with these values:

| Setting at the provider | Value |
|---|---|
| Entity ID (audience) | `https://<server>/account/api/v1/auth/saml` |
| Address for the answer (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Signature | The assertion is signed, not only the response |
| Name ID | Persistent. An email address or a transient ID is refused. |
| Attribute | The email address, as `email` or `mail` |

**LDAP** needs `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` and `LDAP_BASE_DN`. The connection is always encrypted: `ldaps://`, or `ldap://` with `LDAP_START_TLS=true`. `LDAP_CA_CERT` names a private certificate authority, and `LDAP_USER_FILTER` replaces the search filter. It must contain `{username}`, or the server does not start. The sign-in is a request, `POST /account/api/v1/auth/ldap/login` with `username` and `password`. The login page has no form for it.

The rules are the same for both:

- Only members of the server's organization sign in, so a new person is invited first.
- The first sign-in matches the email address from the provider or directory to a member. People must not be able to change that address there themselves.
- Later sign-ins go by the permanent ID, so a new name or email address changes nothing.
- The session ends 12 hours after sign-in, and [the credential lock](/en/docs/single-sign-on#the-credential-lock) applies.

## Identities belong to one server
<!-- proof: deployment-scope -->

A self-hosted server gives itself an id at its first SAML or LDAP sign-in, and every identity linked there carries it. An identity from the Rediacc cloud never signs anybody in on a self-hosted server, and the other way round, even where both use the same identity provider. A person who uses both has two separate accounts.
