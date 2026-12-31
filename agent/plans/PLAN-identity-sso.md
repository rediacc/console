# PLAN: identity and single sign-on -- safety rules first (org-bound sessions, one org gate, device-code and hand-off gates, CEK scope by session, downgrade and trial rules), then linked identities with Google, GitHub, Microsoft and GitLab sign-in on every plan, per-org OIDC with verified domains and company-managed JIT from Professional, enforcement, SCIM 2.0 and group mapping from Business, and SAML and LDAP on dedicated self-hosted instances only

Status: approved -- ASKED:2026-12-03T08:48Z (operator ruling after two parallel red teams: safety rules first, then tiers; social sign-in on all plans; OIDC, verified domains and company-managed JIT from Professional; enforcement, SCIM and group mapping from Business; break-glass on every SSO tier; free options only, Apple excluded) and ASKED:2026-12-03T08:42Z (IdP MFA trusted only by per-org opt-in, for ordinary sign-in, stored on the org-bound session; SAML and LDAP only on dedicated self-hosted instances) and ASKED:2026-12-03T08:36Z (no session until the mailbox is proven, landed separately).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- no customer can sign in with a company or social account today, and the session and org-selection code that SSO would sit on lets one session act in every org its user belongs to, so selling SSO before phase 0 lands would let a weak org's sign-in reach a strict org's data.
Depends-On: no-dep -- every phase builds on code in the tree; the sign-up proof (#9143c719), offboarding with credential revocation (ec3805426d) and the atomic seat claim (#34e86ad5) are separate prerequisites named per box, and the shared files with PLAN-org-security-levels.md are a `Concurrency:` matter, not a plan dependency.
Concurrency: parallel -- phases run in order (0 to 4) and no SSO box ships before every phase 0 box is ticked; private/account/src/services/session.service.ts, routes/auth.ts and services/org.service.ts are shared with PLAN-org-security-levels.md (S1, S2, T2, D1), so F1, F2 and F12 land serially with those boxes and never beside an open one on the same file; the org-gate sweep boxes (F4 to F7) each own a disjoint route list; migrations take the next free number at landing.
Owns: agent/plans/PLAN-identity-sso.md, packages/shared/src/auth/identity-providers.ts, packages/shared/src/auth/__tests__/identity-providers.test.ts, packages/shared/src/auth/index.ts (one export line), packages/shared/src/subscription/constants.ts, packages/shared/src/subscription/types.ts, packages/shared/src/subscription/__tests__/identity-features.test.ts, scripts/gates/check-org-gate-sites.ts, .ci/config/org-gate-sites.json, .ci/rediacc_ci/tests/gates/test_gate_org_gate_sites.py, package.json (one script line), scripts/ci-runner/manifest.ts (one gate entry), scripts/ci-runner/gates.lock.json (one gate entry), .github/workflows/ci-quality.yml (one step), .ci/config/bws-secret-map.json, .ci/rediacc_ci/deploy/set_account_worker_secrets.py, .ci/rediacc_ci/tests/test_deploy_set_account_worker_secrets.py, private/account/package.json, private/account/package-lock.json, private/account/drizzle/*_identity_*.sql, private/account/drizzle/meta/_journal.json, private/account/src/db/schema.ts, private/account/src/types/env.ts, private/account/src/types/user.ts, private/account/src/app.ts (mount lines), private/account/src/container.ts (service registration), private/account/src/routes/index.ts, private/account/src/routes/on-premise-index.ts, private/account/src/entry/cloudflare.ts (scheduled hooks), private/account/src/entry/on-premise.ts, private/account/src/middleware/org-gate.ts, private/account/src/middleware/org-role.ts, private/account/src/middleware/partner.ts, private/account/src/middleware/require-org-membership.ts, private/account/src/middleware/session.ts, private/account/src/middleware/elevated.ts, private/account/src/middleware/api-token.ts, private/account/src/middleware/config-token.ts, private/account/src/middleware/local-factor.ts, private/account/src/utils/request.ts, private/account/src/routes/*.ts (the org-gate sweep, F4 to F7, one call-site swap per route), private/account/src/routes/auth.ts, private/account/src/routes/portal.ts, private/account/src/routes/organization.ts, private/account/src/routes/device-codes.ts, private/account/src/routes/configs.ts, private/account/src/routes/billing.ts, private/account/src/routes/identity.ts, private/account/src/routes/sso.ts, private/account/src/routes/scim.ts, private/account/src/routes/org-identity.ts, private/account/src/services/session.service.ts, private/account/src/services/auth.service.ts, private/account/src/services/org.service.ts, private/account/src/services/device-code.service.ts, private/account/src/services/api-token.service.ts, private/account/src/services/upgrade.service.ts, private/account/src/services/billing.service.ts, private/account/src/services/member-offboarding.service.ts, private/account/src/services/enterprise-bootstrap.service.ts, private/account/src/services/identity/**, private/account/src/dto/identity.dto.ts, private/account/src/email/templates/identity-*, private/account/tests/integration/identity-*.test.ts, private/account/tests/unit/identity-*.test.ts, private/account/e2e/tests/31-sso/**, private/account/e2e/fixtures/keycloak/**, private/account/web/src/lib/config-session/hub-core.ts, private/account/web/src/lib/config-session/hub.ts, private/account/web/src/providers/ConfigSessionProvider.tsx, private/account/web/src/api/client.ts, private/account/web/src/api/identity.ts, private/account/web/src/pages/Login.tsx, private/account/web/src/pages/Authorize.tsx, private/account/web/src/pages/Settings.tsx, private/account/web/src/pages/Team.tsx, private/account/web/src/pages/OrgIdentity.tsx, private/account/web/src/pages/SsoContinue.tsx, private/account/web/src/components/identity/**, private/account/web/src/router.tsx (routes), private/account/web/src/components/AppSidebar.tsx (one nav entry), private/account/web/src/i18n/config.ts (one namespace), private/account/web/src/i18n/locales/*/identity.json, private/account/web/src/i18n/locales/*/auth.json, private/account/web/src/i18n/locales/*/settings.json, private/account/web/src/i18n/locales/*/team.json, private/account/web/src/pages/__tests__/identity-*.test.tsx, private/account/web/src/lib/config-session/__tests__/hub-core-sid.test.ts, private/account/docs/runtime/sso-support-recovery.md, packages/cli/src/services/account/account-client.ts, packages/cli/src/services/account/__tests__/org-session-client-text.test.ts, packages/cli/src/i18n/locales/*/cli.json, packages/www/src/content/docs/*/single-sign-on.md, packages/www/src/content/docs/*/account-security.md
Live-Proof: bench -- every change lands on the account surface (migrations, the session and org-gate rules, the identity, SSO and SCIM routes, scheduled checks), the portal, the CLI's account client text and the www docs, all of which admit bench; renet and the CLI remote paths are not changed, and the dedicated-instance phase is proved on a local on-premise container, not a live target.

## Rulings

- R1 (ASKED:2026-12-03T08:48Z): free options only. Social sign-in with Google, GitHub, Microsoft and GitLab on every plan; Apple is excluded (it costs 99 USD a year).
- R2 (ASKED:2026-12-03T08:48Z): per-org OIDC, DNS TXT domain verification and JIT provisioning from PROFESSIONAL; enforcement, SCIM 2.0 and IdP-group to team mapping from BUSINESS; break-glass on every SSO tier.
- R3 (ASKED:2026-12-03T08:48Z): the safety rules come first, before any SSO is sold. Phase 0 is that set, and no SSO or social box is sold or switched on in production before every phase 0 box is ticked.
- R4 (ASKED:2026-12-03T08:42Z): IdP MFA (`amr`) is trusted only when the org opts in, only for ordinary sign-in, and is stored on the org-bound session; elevation, sensitive token scopes, 2FA and connection changes and the owner still need a local factor.
- R5 (ASKED:2026-12-03T08:42Z): SAML and LDAP exist only on dedicated self-hosted instances (the Node on-premise build, `@node-saml/node-saml` and `ldapts`), never on the shared regions.
- R6 (ASKED:2026-12-03T08:48Z): social sign-in is off by default on enterprise instances (company mode).
- R7 (ASKED:2026-12-03T08:36Z): sign-up opens no session until the mailbox is proven (`email_proven_at`), fixed separately under #9143c719; this plan relies on it and boxes none of it.

## Context (checked 2026-12-03 against the tree)

1. Sessions are per user, not per org. `openSession` (private/account/src/services/session.service.ts:168) and `mintRefreshToken` (:188) write `refresh_tokens` rows carrying `session_id`, `signed_in_at` and `country` (private/account/src/db/schema.ts:241-261) and no org, method or connection. `POST /auth/refresh` (private/account/src/routes/auth.ts:308-344) revokes the old row and mints a new one with the same session id and sign-in time, re-checking nothing but the user's existence.
2. The access token is an HS256 JWT with `sub`, `email`, `role` and `sid` (private/account/src/types/user.ts:73-81), read by `sessionAuth()` (private/account/src/middleware/session.ts:8-35). Both cookies are `SameSite=Strict` (private/account/src/services/session.service.ts:349-367), so a cookie set on a cross-site IdP redirect is not sent on that same navigation.
3. The org a request acts on is chosen per request from `?orgId` or `X-Org-Id` by `readRequestedOrgId` (private/account/src/utils/request.ts:180-186), then `orgService.selectUserOrg` (private/account/src/services/org.service.ts:385-415) or `resolveUserOrg` (:420-423) checks membership. Measured 2026-12-03: 77 `readRequestedOrgId(`, 74 `resolveUserOrg(` and 4 `selectUserOrg(` occurrences across 37 non-test files under private/account/src, with `requireOrgRole` (private/account/src/middleware/org-role.ts:23-57) and `requirePartner` (private/account/src/middleware/partner.ts) repeating the same pair. Any session therefore reaches every org its user belongs to.
4. `POST /portal/org/switch` (private/account/src/routes/organization.ts:305-325) only reads the target org back; nothing is bound. `POST /portal/org/transfer-ownership` (:276-287) calls `orgService.transferOwnership` (private/account/src/services/org.service.ts:1314-1347), which moves ownership at once behind `requireElevated()`.
5. Device-code approval (`POST /device-codes/:userCode/approve`, private/account/src/routes/device-codes.ts:286-350) reads the org from the request and `deviceCodeService.approve` records `approvedOrgId` (private/account/src/services/device-code.service.ts:480-515); `mintLoginToken` (:523) resolves the org again at claim. The config hand-off (`POST /device-codes/:deviceCode/config-handoff`, private/account/src/routes/device-codes.ts:239-256) checks `requireTwoFactor()` and nothing about the org.
6. The portal's CEK custodian keys each unlocked store by the scope `<userId>:<storeId>` (private/account/web/src/lib/config-session/hub-core.ts:10, built at private/account/web/src/providers/ConfigSessionProvider.tsx:613); a sign-out or a refused request does not lock it, so a second sign-in in the same browser inherits an unlocked store.
7. Credential writes: `/portal/set-password` (private/account/src/routes/portal.ts:728), `PUT /portal/settings` with email and password (private/account/src/routes/portal.ts:749-770), `/auth/2fa/setup`, `/auth/2fa/enable` and `/auth/2fa/disable` (private/account/src/routes/auth.ts:920-1015), `POST /configs/passkey/register` (private/account/src/routes/configs.ts:2375) and `DELETE /configs/passkey` (:1002), and the config recovery routes (private/account/src/routes/configs.ts:1297, :1326).
8. CLI login tokens are API tokens with an idle and an absolute life (`LOGIN_TOKEN_IDLE_MS`, private/account/src/services/api-token.service.ts:83), revoked by `revokeLoginToken`, `revokeAllLoginTokens` and `revokeAllCreatedBy` (:464-500). Config tokens live in `config_tokens` (private/account/src/db/config-schema.ts:815) behind `configTokenAuth` and `requireOrgMembership()` (private/account/src/middleware/require-org-membership.ts:18-33).
9. Plans: `PLAN_FEATURES` and `PLAN_LIMITS` (packages/shared/src/subscription/constants.ts:28-82, :272-331) carry no identity flag; `PLAN_ORDER` is FREE, COMMUNITY, PROFESSIONAL, BUSINESS, ENTERPRISE (:353-358); `TRIAL_PERIOD_DAYS = 14` (:348). The tree holds no self-serve trial start and no self-serve downgrade: the portal reads `metadata.trialing` (private/account/src/routes/portal.ts:379-380), `POST /portal/billing/upgrade` (private/account/src/routes/billing.ts:79-111) moves up, and `upgradeService.revert` and `revertOverdue` (private/account/src/services/upgrade.service.ts:415, :465) move an unpaid upgrade back down.
10. Seats: `memberCap` and `assertMemberCapacity` (private/account/src/services/org.service.ts:436-500) bound members by plan, and an active partner org is exempt from the cap. The race between two concurrent claims is fixed separately (#34e86ad5).
11. Offboarding: `offboardOrgMember` (private/account/src/services/member-offboarding.service.ts:80) revokes every credential a member holds in an org and throws 409 `CONFIG_SAFETY_NET` with nothing changed when the store would lose its safety net. `org_memberships` has no suspended state (private/account/src/db/schema.ts:652-658).
12. Company mode: `EnterpriseBootstrapService.isCompanyMode` (private/account/src/services/enterprise-bootstrap.service.ts:72) marks an enterprise instance, and `/register` then admits only invited addresses (:98-108). The dedicated self-hosted build is private/account/src/entry/on-premise.ts with `createOnPremiseRoutes` (private/account/src/routes/on-premise-index.ts).
13. Abuse controls: `requireTurnstile(action)` (private/account/src/middleware/turnstile.ts:27) guards `/auth/login`, `/auth/forgot` and `/auth/magic-link` (private/account/src/routes/auth.ts:93-101); `rateLimit` (private/account/src/middleware/rate-limit.ts:69). Short-lived signed state exists as `signState` and `verifyState` (private/account/src/services/session.service.ts:110-130), used today for flows that need no single-use guarantee.
14. Secrets: a sealed secret at rest has one precedent, `ACCOUNT_BACKUP_STORE_KEK` (private/account/src/types/env.ts:387-390, private/account/src/services/backup-store-seal.ts). Per-region Worker secrets are read through `SUFFIXED_PREFIXES` (.ci/rediacc_ci/deploy/set_account_worker_secrets.py:131-135) and named in .ci/config/bws-secret-map.json.
15. `jose` 6.2.18 is present in private/account/node_modules only as a transitive dependency; private/account/package.json does not declare it.
16. No user-erasure path exists in private/account/src today (no `delete(users)` outside tests); the identity tombstone below is written for the one that lands.
17. The account migrations top out at 0180 in the tree (private/account/drizzle/0180_public_quote_contact_consent.sql); each box takes the next free number at landing, named `NNNN_identity_<topic>.sql`.

## Design

### D1. Org-bound sessions

`refresh_tokens` gains `org_id`, `auth_method` (`password | magic_link | passkey | social:<provider> | oidc | saml | ldap`), `connection_id` (null outside an org connection), `idp_amr` (JSON, null unless the org trusts it, D11), `idp_auth_time` and `idp_sid`. `openSession` takes `{orgId, method, connectionId?, amr?, authTime?, sid?}`; the access token gains `org` and `amr` claims beside `sid`.

A local sign-in binds to the user's only org, or to the org the login page named, or (several orgs and none named) to the org of the user's last session with an `org_selection_required` prompt after sign-in. A user with no org binds once `resolveUserOrg` provisions one.

`POST /auth/refresh` copies org, method, connection and IdP fields to the new row and re-checks, in order: the membership is active (not suspended), the connection still exists and is enabled, the linked identity still exists, the method still satisfies the org's enforcement (D11), and `now < signed_in_at + N h` for an SSO or social session (Open ruling 1). Any failure revokes the session and answers 401 `{code: 'SESSION_REBIND', reason}`. A row with null `org_id` (every row before the migration) is refused the same way, so each user signs in once after deploy; no back-fill.

`POST /portal/org/switch` becomes a re-bind: for a local session it mints a new session bound to the target org when the session's method satisfies that org's enforcement, else 403 `{code: 'SSO_REQUIRED', loginUrl}`; an SSO session is never re-bound to another org and gets the same 403. `listActiveSessions` and the sessions page show, for an SSO session, only sessions bound to its org.

### D2. One org gate

private/account/src/middleware/org-gate.ts exports `orgGate(c, opts)` and the middleware form `requireOrg(opts)`. It reads the requested org (`readRequestedOrgId`), refuses with 403 `{code: 'ORG_SESSION_MISMATCH', sessionOrgId}` when it differs from the session's org, checks membership and role through `selectUserOrg`, and returns `{org, role, session: {method, connectionId, amr}}`. Options: `roles`, `feature` (a plan flag, D5), `localFactor` (D11). API tokens and config tokens already carry their org; the gate compares the token's org to a requested org the same way.

Every route moves to the gate. After the sweep, `readRequestedOrgId(`, `selectUserOrg(` and `resolveUserOrg(` appear only in org-gate.ts, org.service.ts and the two services that resolve a stored org (device-code.service.ts, billing.service.ts). The gate `check:ci-org-gate-sites` (scripts/gates/check-org-gate-sites.ts) counts the call sites per file from a TypeScript AST and compares them with .ci/config/org-gate-sites.json, a shrink-only map; it proves itself first on a planted control (a new call site in a scratch copy must fire, a removed one must demand a shrink), and fails on a new site, a grown count or a stale entry.

### D3. Device-code approval and config hand-off

Both are org gates. Approval refuses when the approving session's org differs from the org the request names (or, with none named, binds to the session's org); the method must satisfy the org's enforcement, and an SSO session approves only for its own org. `mintLoginToken` re-checks the same at claim and records the method on the token (`api_tokens.auth_method`). The config hand-off adds the same check: the store's org equals the session's org, and enforcement is met.

### D4. CEK custody scope

The scope becomes `<userId>:<sid>:<storeId>`; `/portal/me` returns the opaque session id. A new hub message `lock-all` locks every scope of the origin; the portal sends it on sign-out and when any request answers 401 or 403 with `SESSION_REBIND`, `SESSION_EXPIRED`, `ORG_SESSION_MISMATCH` or `SSO_REQUIRED` (private/account/web/src/api/client.ts). A tab whose session id changes leaves its old scope locked.

### D5. Plans, downgrade, trial and partner orgs

`FeatureFlags` gains `socialSignIn` (every plan), `orgSso`, `verifiedDomains` and `jitProvisioning` (PROFESSIONAL up), `ssoEnforcement`, `scim` and `groupMapping` (BUSINESS up). packages/shared/src/auth/identity-providers.ts holds the provider list (google, github, microsoft, gitlab), each provider's issuer rule (D7) and `identityFeaturesFor(planCode)`.

Downgrade and lapse: a plan change below a plan whose identity features the org has configured is refused with 409 `{code: 'SSO_CONFIGURED_DOWNGRADE', features}` until those features are turned off; `upgradeService.revert` and `revertOverdue` (a lapse, not a choice) never loosen: enforcement stays on and frozen, SCIM tokens stop being accepted (`scim_paused`), and no new connection or domain is admitted. Only the owner, in an SSO session that also proved a local factor, turns frozen enforcement off.

Trial: `trial_claims` (`card_fingerprint_hash`, `verified_domain`, `org_id`, `claimed_at`) and `assertTrialEligible({cardFingerprint, verifiedDomain})` refuse a second trial for a card or a verified domain; whatever trial-start path lands calls it. During a trial (`metadata.trialing`), JIT adds at most 5 members (a constant in identity-providers.ts).

Partner orgs: identity features follow the partner org's own plan; JIT and SCIM in a partner org count against `PARTNER_SSO_SEAT_CAP` (a separate cap, since partner orgs are exempt from `memberCap`); a partner's connection, domain or SCIM token never acts in a customer org, and partner-customer links grant no identity right.

### D6. Linked identities

`user_identities` (`id`, `user_id`, `connection_id` (a provider id for social, an `org_sso_connections.id` for org OIDC), `issuer`, `subject`, `tenant_id`, `email_at_link`, `linked_at`, `last_sign_in_at`), unique on `(connection_id, issuer, subject)`. The key never uses the email. Microsoft is keyed by `tid` + `oid` (subject = `oid`, `tenant_id` = `tid`).

First link: an unlinked IdP identity whose email matches an existing account links only when the user proves the mailbox (a code to that address) or already holds a session in this browser; the link completes on a same-site interstitial (`/account/sso/continue`, private/account/web/src/pages/SsoContinue.tsx) that POSTs back with a one-use token, because the `SameSite=Strict` session cookies are not sent on the IdP's cross-site redirect. An unknown email creates an account only where sign-up is open (not in company mode) and with `email_proven_at` set from the provider's verified email.

Settings lists linked identities; unlinking needs a local factor and is refused for the last way in. Login routing is never by email domain: an org connection is reached through the org's login URL (`/account/login/<org-login-slug>`) or through an identity already linked; the login page never lists org names before authentication and shows the host it serves.

### D7. Social providers

Google (issuer `https://accounts.google.com`; a Workspace org connection pins `hd`), GitHub (OAuth, no OIDC: the account is the GitHub user id, the email comes from `/user/emails` primary and verified; accounts younger than the minimum age, Open ruling 3, or without a verified primary email are refused), Microsoft (the v2 endpoint with `common` for personal and work accounts as SOCIAL sign-in only; an org connection pins the tenant's own issuer and refuses `common` and `organizations`), GitLab (gitlab.com OIDC). On a company-mode instance social sign-in is off until the owner turns it on.

### D8. Protocol hardening (shared by social and org OIDC)

`private/account/src/services/identity/oidc-client.ts` over `jose`: authorization code with PKCE S256; a per-flow `__Host-` cookie (`SameSite=Lax`, `Secure`, path `/`) holding the flow id; the flow row (`identity_flows`: `state`, `nonce`, `code_verifier`, `connection_id`, `return_to`, `expires_at`, `consumed_at`) consumed once; RFC 9207 `iss` checked on the callback; ID token `iss`, `aud`, `azp` (when present or several audiences), `nonce`, `exp`, `iat` and `auth_time` against `max_age` with 60 s skew. Algorithms RS256 and ES256 only; `jku`, `x5u` and an embedded `jwk` ignored; `jwks_uri` pinned at connection save, a refetch on an unknown `kid` at most once per 5 minutes per connection.

Discovery and JWKS fetches go through `safeFetch`: https on port 443 only, every resolved address public (no loopback, private, link-local, CGNAT or metadata ranges), no redirects, 5 s timeout, 256 KB cap. `return_to` is stored in the flow row and must be a same-origin path on an allowlist. Turnstile guards each start route, rate limits apply per connection and per IP or ASN, and no ID token, access token or claim set is logged.

### D9. Per-org OIDC connections (PROFESSIONAL)

`org_sso_connections` (`id`, `org_id`, `issuer`, `client_id`, `client_secret_sealed`, `client_secret_last4`, `jwks_uri`, `pinned_tenant` (Entra `tid` or Google `hd`), `trust_idp_mfa` (default false), `enabled`, `suspended_reason`, timestamps). The client secret is write-only: the API answers its last 4 characters, and the sealed value is stored under `ACCOUNT_SSO_SECRET_KEK_<REGION>`, a server KEK separate from every config CEK, sealed the way backup-store-seal.ts seals a store key. Creating, changing or deleting a connection needs owner or admin, a local factor and elevation, and writes `org.sso.connection_*` events. A shared issuer (Google, Microsoft) without a pinned tenant is refused.

Back-channel logout (`POST /account/sso/backchannel/<connection>`) verifies the logout token and ends every session with that `idp_sid` or subject; for an SSO session the gate reads the session row on each request, so the logout bites at once rather than at the next refresh. Identity rows live in the org's region (the regional Worker's D1).

### D10. Verified domains and company-managed JIT (PROFESSIONAL)

`org_domains` (`org_id`, `domain`, `txt_token`, `verified_at`, `last_checked_at`, `lapsed_at`). Verification is by an exact-name TXT record `_rediacc-verify.<domain>` holding the org's random token; the claim is non-exclusive (two orgs may verify the same domain; it grants JIT rights, never routing). A public-suffix domain (the PSL, private section included) or a free-mail domain is refused. A daily re-check marks a lapsed claim and suspends every connection relying on it until it verifies again.

JIT creates a member only for an email at one of the org's verified domains. A JIT user is company-managed (`users.managed_by_org_id`): the user joins no other org, holds no password, passkey or TOTP until a mailbox code proves the address, and loses access (membership suspended) after N days without an SSO sign-in (Open ruling 2). Every JIT add claims a seat through the atomic seat claim (#34e86ad5).

### D11. Enforcement, local factors, break-glass, ownership (BUSINESS for enforcement)

Enforcement (`org_identity_settings.sso_enforced`): every org gate refuses a session whose method is not the org's connection, except the break-glass owner. Turning it on revokes or caps every non-SSO credential the org's members hold for that org: config tokens are revoked, CLI login tokens and API tokens minted from a non-SSO session are revoked, and later mints carry the session's method. Turning it off needs the owner in an SSO session that also proved a local factor.

SSO sessions are not credential sessions: an SSO or social session cannot add or change a password, passkey, TOTP, email or recovery material (the routes of Context 7), answering 403 `{code: 'LOCAL_FACTOR_REQUIRED'}`. `requireLocalFactor()` (private/account/src/middleware/local-factor.ts) accepts a fresh TOTP or passkey proof bound to the session id; `requireElevated()` asks for it on an SSO session.

IdP MFA: when the org sets `trust_idp_mfa` and the ID token's `amr` carries `mfa`, `otp`, `hwk` or `swk`, the session records it and the org's 2FA requirement (PLAN-org-security-levels.md D4) counts as met for ordinary sign-in only. Elevation, sensitive token scopes, 2FA and connection changes and every owner action still need a local factor.

Break-glass: the owner keeps one local factor (passkey or TOTP plus password) that enforcement never blocks, on every SSO tier; only the owner can disable it, and its use mails every admin and the security contact.

Ownership transfer: requires a fresh authentication (`max_age=300` on an SSO session, `auth_time` within 300 s; a local proof within 300 s otherwise), a code to the owner's mailbox, and a 24 h delay with a notice to the owner and admins that any of them can cancel; `transferOwnership` runs from the scheduled handler when the delay passes.

Support recovery (an org locked out of its IdP) follows only the written runbook private/account/docs/runtime/sso-support-recovery.md: proof of the billing card holder, a fresh DNS TXT re-proof of a verified domain, and a 72 h notice to every owner and admin before any change.

### D12. SCIM 2.0 and group mapping (BUSINESS)

`/scim/v2/Users` and `/scim/v2/Groups` (private/account/src/routes/scim.ts) behind a per-org bearer token with its own prefix (`rdc_scim_`), stored hashed, shown once. POST and PATCH `active=true` add within the seat cap and a daily add limit (Open ruling 4); no invite mail is sent, and one daily digest lists the changes to the owner and admins. DELETE or `active=false` calls `offboardOrgMember`; on its 409 `CONFIG_SAFETY_NET` the membership is set suspended (`org_memberships.suspended_at`), the owners are alerted and the call answers a non-2xx SCIM error. SCIM and group mapping never change or remove the owner or either of the last two admins.

Group mapping (`org_group_mappings`: `connection_id`, `group`, `team_id`, `role`) sets team membership at each SSO sign-in and SCIM group change, within the same owner and last-admins rule.

### D13. Dedicated instances: SAML and LDAP

Only in the on-premise build (private/account/src/entry/on-premise.ts, `createOnPremiseRoutes`), behind `@node-saml/node-saml` and `ldapts`; the shared regions' bundle carries neither (a test asserts the Cloudflare entry's import graph excludes both). SAML: signed assertions required, `InResponseTo` checked against the flow row, audience and recipient pinned, replay cache by assertion id. LDAP: LDAPS or StartTLS only, bind as the user, the user's DN found by a service search with escaped filters. Identities on a dedicated instance belong to that deployment and never link to an identity on a shared region.

### D14. Privacy and erasure

Identity rows are deleted on user erasure, keeping only `sha256(issuer|subject)` in `identity_tombstones`, so an account re-created with the same email inherits no link, membership or JIT right. No ID token, claim set or SCIM body is logged; events record ids and outcomes only.

## Boxes

### Phase 0: safety foundations (2 to 3 weeks)

- [x] F1 [writer] Org-bound session storage per D1: migration `NNNN_identity_session_binding.sql` (the six `refresh_tokens` columns), `openSession` and `mintRefreshToken` taking the binding, the `org` and `amr` claims in the access token and `AccessTokenPayload`; tests first: a sign-in with one org binds it, with several and a named org binds the named one, the access token carries `org`, and a refresh copies org, method and connection. Accept: `cd private/account && npx vitest run tests/integration/identity-session-binding.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T10:20:36Z by d778be9d: session binding landed commit:3621a9738d; vitest 115 rc=0, typecheck rc=0
- [x] F2 [writer] Refresh re-checks per D1 in private/account/src/routes/auth.ts and session.service.ts; tests first with a fixed clock: a suspended membership, a removed linked identity, a disabled connection and a method that no longer meets enforcement each answer 401 `SESSION_REBIND` with the session revoked, an SSO session past `signed_in_at + 12 h` is refused, a local session is not capped, and a pre-migration row with null `org_id` is refused. Accept: `cd private/account && npx vitest run tests/integration/identity-refresh-rechecks.test.ts` rc 0.
  Depends on: F1.
  Needs: none
    (ticked) 2026-12-03T12:23:06Z by d778be9d: F2 refresh re-checks landed with the account gitlink a2a18201ac (recheckBinding, revokeSessionOf, the 12 hour cap); identity-refresh-rechecks 18 passed rc 0
- [x] F3 [writer] The gate function per D2: private/account/src/middleware/org-gate.ts (`orgGate`, `requireOrg`), `requireOrgRole` and `requirePartner` rebuilt on it; tests first: a request naming another org than the session's answers 403 `ORG_SESSION_MISMATCH`, a matching one passes with role, a removed member answers 403 `not_org_member`, an API token naming another org is refused, and the role and feature options refuse as documented. Accept: `cd private/account && npx vitest run tests/integration/identity-org-gate.test.ts` rc 0.
  Depends on: F1.
  Needs: none
    (ticked) 2026-12-03T13:21:43Z by d778be9d: present-sweep 2026-12-03: the box's files and tests are in the tree, landed in 725c922229 (sweep result line read against the tree)
- [x] F4 [writer] Org-gate sweep, group A: routes/organization.ts, portal.ts, billing.ts, api-tokens.ts, unattended.ts, configs.ts move every `readRequestedOrgId`/`resolveUserOrg`/`selectUserOrg` call to `orgGate`; tests first: one cross-org request per file answers 403 `ORG_SESSION_MISMATCH`. Accept: `cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-a.test.ts` rc 0.
  Depends on: F3.
  Needs: none
    (ticked) 2026-12-03T20:06:35Z by d778be9d: commit:6f834a29d9 carries private/account bc9c5e1a (first console gitlink holding it): organization.ts, portal.ts, billing.ts, api-tokens.ts, unattended.ts, configs.ts resolve through orgGate, no readRequestedOrgId/resolveUserOrg/selectUserOrg call left; accept: cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-a.test.ts rc=0 (16 passed)
- [x] F5 [writer] Org-gate sweep, group B: routes/advisories.ts, stack-labels.ts, redeem.ts, portal-invoices.ts, portal-eval.ts, portal-delegation-certs.ts, machine-passes.ts, limit-requests.ts, feedback.ts, feedback-share.ts; tests first as F4. Accept: `cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-b.test.ts` rc 0.
  Depends on: F3.
  Needs: none
    (ticked) 2026-12-03T20:06:36Z by d778be9d: commit:b2cf466bf7 (private/account 741c0996, in the committed gitlink): the ten group-B route files resolve through orgGate, no legacy resolver call left; accept: cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-b.test.ts rc=0 (23 passed)
- [x] F6 [writer] Org-gate sweep, group C: routes/console-recipes.ts, console-executor.ts, console-runs.ts, console-audit.ts, executor-slices.ts, fix-approvals.ts, action-requests.ts, babysit.ts, ai-credits.ts, ai-usage.ts, proxy.ts; tests first as F4. Accept: `cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-c.test.ts` rc 0.
  Depends on: F3.
  Needs: none
    (ticked) 2026-12-03T20:06:37Z by d778be9d: commit:dbcfdec85e (private/account 6a03f484, in the committed gitlink): the eleven group-C route files resolve through orgGate, no legacy resolver call left; accept: cd private/account && npx vitest run tests/integration/identity-org-gate-sweep-c.test.ts rc=0 (22 passed)
- [x] F7 [writer] Org-gate sweep, group D and the count gate per D2: routes/forensics.ts, forensics-portal.ts, eligibility.ts and any file the gate's first run still lists, then scripts/gates/check-org-gate-sites.ts with .ci/config/org-gate-sites.json, .ci/rediacc_ci/tests/gates/test_gate_org_gate_sites.py (green on the tree; a planted new site fires; a removed site demands a shrink), three-point wiring in `quality-account` and the traced contract. Accept: `npm run check:ci-org-gate-sites` rc 0, `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/gates/test_gate_org_gate_sites.py` rc 0 and `npm run check:ci-gate-contract` rc 0.
  Depends on: F4, F5, F6.
  Needs: none
    (ticked) 2026-12-08T17:13:43Z by d778be9d: F7 present: org-gate sweep D in account 4c983557, count gate b22a7a8a2f 2321749b0b 6e75b65b62; npm run check:ci-org-gate-sites rc=0, test_gate_org_gate_sites 5 passed rc=0 commit:b22a7a8a2f
- [x] F8 [writer] Org switch as re-bind per D1 in routes/organization.ts: tests first: a local session switching mints a new session bound to the target org and ends the old one, a switch into an org that enforces SSO answers 403 `SSO_REQUIRED` with its login URL, and an SSO session's switch answers 403. Accept: `cd private/account && npx vitest run tests/integration/identity-org-switch.test.ts` rc 0.
  Depends on: F3.
  Needs: none
    (ticked) 2026-12-03T12:12:19Z by d778be9d: F8 org switch re-binds the session, landed in 725c922229 (account ba42b6bb + e2b62fb7); identity-org-switch with identity-org-gate 24 passed rc 0 on the landed tree
- [x] F9 [writer] Device-code and hand-off gates per D3 in routes/device-codes.ts and services/device-code.service.ts, with `api_tokens.auth_method` (migration `NNNN_identity_token_method.sql`); tests first: approval for an org other than the session's answers 403, approval with no org named binds the session's org, a claim after the approver lost the org mints nothing, the minted token records the method, and a hand-off for another org's store answers 403. Accept: `cd private/account && npx vitest run tests/integration/identity-device-code-gate.test.ts` rc 0.
  Depends on: F3.
  Needs: none
    (ticked) 2026-12-03T20:08:34Z by d778be9d: commit:abd42b8db5 carries private/account 1fa9399d (first console gitlink holding it): device-code and hand-off org gates, api_tokens.auth_method; accept: cd private/account && npx vitest run tests/integration/identity-device-code-gate.test.ts rc=0 (13 passed); review findings 1fa9399d.1-.3 stay open for their own fix
- [x] F10 [writer] CEK custody scope per D4: private/account/web/src/lib/config-session/hub-core.ts and hub.ts (`lock-all`), ConfigSessionProvider.tsx (the sid in the scope), api/client.ts (the lock on the four codes and on sign-out), `sessionId` on `/portal/me`; tests first: a second session id in the same browser does not inherit an unlocked scope, `lock-all` locks every scope, and a 403 `ORG_SESSION_MISMATCH` locks. Accept: `cd private/account/web && npx vitest run src/lib/config-session/__tests__/hub-core-sid.test.ts` rc 0.
  Depends on: F1.
  Needs: none
    (ticked) 2026-12-03T13:20:11Z by d778be9d: F10 CEK custody scope landed in 87aba7dcaf; hub-core-sid tests rc 0 on the landed tree
- [x] F11 [writer] Plan flags and downgrade per D5: `FeatureFlags` and `PLAN_FEATURES` in packages/shared/src/subscription, packages/shared/src/auth/identity-providers.ts with `identityFeaturesFor`, the downgrade refusal and the lapse freeze in services/upgrade.service.ts; tests first: each plan's flags match R2, a downgrade below a configured feature answers 409 `SSO_CONFIGURED_DOWNGRADE`, `revertOverdue` leaves enforcement on and pauses SCIM. Accept: `cd packages/shared && npx vitest run src/subscription/__tests__/identity-features.test.ts` rc 0 and `cd private/account && npx vitest run tests/integration/identity-downgrade-freeze.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T13:21:44Z by d778be9d: present-sweep 2026-12-03: the box's files and tests are in the tree, landed in a2a18201ac (sweep result line read against the tree)
- [x] F12 [writer] Ownership transfer per D11 in services/org.service.ts and routes/organization.ts: a pending transfer row, the 300 s freshness check, the owner mailbox code, the 24 h delay run from the scheduled handler, the cancellable notice (templates `identity-transfer-*`); tests first: a stale session answers 403, a missing mailbox code answers 403, the transfer happens only after 24 h, any admin's cancel stops it, and the notice reaches owner and admins. Accept: `cd private/account && npx vitest run tests/integration/identity-ownership-transfer.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T10:24:04Z by d778be9d: ownership transfer landed commit:6ec9b3d7d3; vitest 72 rc=0, typecheck rc=0
- [x] F13 [writer] Trial and partner rules per D5: `trial_claims` (migration `NNNN_identity_trial_claims.sql`), `assertTrialEligible`, the JIT trial cap constant, `PARTNER_SSO_SEAT_CAP`; tests first: a second trial by the same card fingerprint or verified domain is refused, a partner org's identity features follow its own plan, and a partner member gets no identity right in a customer org. Accept: `cd private/account && npx vitest run tests/integration/identity-trial-partner.test.ts` rc 0.
  Depends on: F11.
  Needs: none
    (ticked) 2026-12-03T20:08:37Z by d778be9d: commit:d7f8c61ff9 (private/account 246b6649, in the committed gitlink) lands trial_claims, assertTrialEligible and the partner seat cap; accept: cd private/account && npx vitest run tests/integration/identity-trial-partner.test.ts rc=0 (14 passed)
- [x] F14 [writer] CLI text for the new refusals in packages/cli/src/services/account/account-client.ts and en/cli.json: `ORG_SESSION_MISMATCH`, `SSO_REQUIRED` (with the login URL) and `SESSION_REBIND`; tests first, driving `accountServerFetch` with the server's real bodies: each prints the org or URL and exits non-zero. Accept: `cd packages/cli && npx vitest run src/services/account/__tests__/org-session-client-text.test.ts` rc 0.
  Depends on: F2, F8.
  Needs: none
    (ticked) 2026-12-03T20:06:38Z by d778be9d: commit:3acdbb7aae lands the ORG_SESSION_MISMATCH, SSO_REQUIRED and SESSION_REBIND lines in packages/cli account-client.ts and en/cli.json; accept: cd packages/cli && npx vitest run src/services/account/__tests__/org-session-client-text.test.ts rc=0 (4 passed)
- [x] LB0 [live] On bench eu with the branch deployed (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`): a user in two orgs signs in bound to org A; a request naming org B answers 403 `ORG_SESSION_MISMATCH` and locks the unlocked store; `/portal/org/switch` to B re-binds; a device code approved in A cannot be claimed for B; a pre-deploy session is asked to sign in again. Accept: the response bodies, the CLI output and screenshots recorded in the box tick.
  Depends on: F2, F7, F8, F9, F10, F14.
  Needs: bench-deploy
    (ticked) 2026-12-20T19:35:42Z by d778be9d: bench eu 2026-12-20: sign-in bound to A, B-naming request 403 ORG_SESSION_MISMATCH, /portal/org/switch re-binds, device code approved in A refused for B (token is for A), unbound refresh row 401 SESSION_REBIND (simulated by D1 UPDATE); store lock leg: store 945178a3 created by bench_store.run_setup rc 0, unlocked in a browser, a request naming org C answered 403 ORG_SESSION_MISMATCH and the chip went locked; screenshots /tmp/writers-now/lv/shots/lb0-store-unlocked.png lb0-store-after-mismatch.png; bodies /tmp/writers-now/lv/lb0-log.json

### Phase 1: linked identities and social sign-in (2 weeks)

- [x] L1 [writer] Declare `jose` in private/account/package.json (the version already resolved, 6.2.18) through `npm run pins -- lockfiles private/account`, then `oidc-client.ts` per D8 under private/account/src/services/identity/: PKCE, the flow row (migration `NNNN_identity_flows.sql`), the `__Host-` cookie, ID token checks, the alg allowlist, the pinned JWKS and its rate-limited refetch; tests first against a local signing key: a replayed state, a wrong `iss` on the callback, a wrong `aud`, a missing `azp` with two audiences, a bad nonce, an HS256 token, a token with `jku` and an `auth_time` older than `max_age` + 60 s are each refused, and a valid flow returns the claims. Accept: `cd private/account && npx vitest run tests/unit/identity-oidc-client.test.ts` rc 0 and `npm run check:ci-lockfile` rc 0.
  Needs: none
    (ticked) 2026-12-03T10:20:38Z by d778be9d: OIDC client landed commit:3a67cc20ee; vitest 34 rc=0, typecheck rc=0
- [x] L2 [writer] `safeFetch` per D8 in private/account/src/services/identity/safe-fetch.ts; tests first with a stub resolver: http, port 8443, a name resolving to 10.0.0.1, 127.0.0.1, 169.254.169.254, 100.64.0.1 or `::1`, a redirect, a slow body and a 300 KB body are each refused, and a public https answer passes. Accept: `cd private/account && npx vitest run tests/unit/identity-safe-fetch.test.ts` rc 0.
  Needs: none
    (ticked) 2026-12-03T10:05:44Z by d778be9d: landed commit:bb094d5998; vitest rc=0, typecheck rc=0
- [x] L3 [writer] `user_identities` and `identity_tombstones` per D6 and D14 (migration `NNNN_identity_user_identities.sql`), private/account/src/services/identity/identity.service.ts (`findByKey`, `link`, `unlink`, `eraseUser`); tests first: the unique key is `(connection_id, issuer, subject)`, two identities with the same email stay distinct, a Microsoft identity keys on `tid` + `oid`, unlinking the last way in is refused, and erasure leaves only the hashed key so a re-created email inherits nothing. Accept: `cd private/account && npx vitest run tests/integration/identity-store.test.ts` rc 0.
  Depends on: F1.
  Needs: none
    (ticked) 2026-12-03T12:32:16Z by d778be9d: L3 identity store present: identity.service.ts findByKey link unlink eraseUser with migration 0194, carried by the landed tree at 0ed90fd9c5; identity-store 7 tests rc 0
- [x] L4 [writer] First link and the interstitial per D6: private/account/src/routes/identity.ts (`/auth/identity/:provider/start`, `/callback`, `/continue`), the mailbox-code path, Turnstile on start, rate limits; tests first: a callback for an email that matches an account without a session or mailbox code links nothing, the same with a code links, an existing session links, the continue POST without its one-use token is refused, `return_to` off the allowlist falls back to the portal root, and no token or claim reaches the log. Accept: `cd private/account && npx vitest run tests/integration/identity-first-link.test.ts` rc 0.
  Depends on: L1, L2, L3.
  Needs: none
    (ticked) 2026-12-03T12:32:13Z by d778be9d: L4 sign-in routes landed in c3ac786011 and wired to the providers in 0ed90fd9c5; identity-first-link 10 tests and the provider suites 41 passed rc 0
- [x] L5 [writer] Google and GitHub per D7 in private/account/src/services/identity/providers/google.ts and github.ts, the env names in private/account/src/types/env.ts; tests first with recorded provider answers: a Google token with an unverified email is refused, a GitHub account younger than 7 days or with no verified primary email is refused, and each provider's identity keys on its stable id. Accept: `cd private/account && npx vitest run tests/integration/identity-provider-google-github.test.ts` rc 0.
  Depends on: L4.
  Needs: none
    (ticked) 2026-12-03T12:25:06Z by d778be9d: social providers landed in a746f1b8e9; provider tests rerun on the landed tree rc 0, typecheck rc 0 in the lease
- [x] L6 [writer] Microsoft and GitLab per D7 in providers/microsoft.ts and gitlab.ts; tests first: a Microsoft token's identity is `tid` + `oid`, a token from another tenant under `common` creates a distinct identity, a GitLab token with an unconfirmed email is refused. Accept: `cd private/account && npx vitest run tests/integration/identity-provider-microsoft-gitlab.test.ts` rc 0.
  Depends on: L4.
  Needs: none
    (ticked) 2026-12-03T12:25:07Z by d778be9d: social providers landed in a746f1b8e9; provider tests rerun on the landed tree rc 0, typecheck rc 0 in the lease
- [x] L7 [writer] Social sign-in sessions and credential lock per D1 and D11: a social session is bound with `social:<provider>`, capped at N hours, and refused by `requireLocalFactor()` on the routes of Context 7 (private/account/src/middleware/local-factor.ts, wired in portal.ts, auth.ts and configs.ts); company mode keeps social sign-in off until the owner enables it (enterprise-bootstrap.service.ts); tests first: a social session cannot set a password, add a passkey or TOTP, change the email or touch recovery, each answering 403 `LOCAL_FACTOR_REQUIRED`, a fresh TOTP proof on the same session admits the change, and a company-mode instance answers 404 on social start until enabled. Accept: `cd private/account && npx vitest run tests/integration/identity-social-session.test.ts` rc 0.
  Depends on: L5, F2.
  Needs: none
    (ticked) 2026-12-03T13:21:45Z by d778be9d: present-sweep 2026-12-03: the box's files and tests are in the tree, landed in 0443bbb306 (sweep result line read against the tree)
- [x] L8 [writer] Secret names: OAUTH_{GOOGLE,GITHUB,MICROSOFT,GITLAB}_CLIENT_{ID,SECRET} added to `SUFFIXED_PREFIXES` (.ci/rediacc_ci/deploy/set_account_worker_secrets.py) with suffixes `_EU`, `_US`, `_ASIA`, `_BENCH_EU`, `_BENCH_US`, `_BENCH_ASIA`, the names in .ci/config/bws-secret-map.json once Operator steps 2 to 6 have created them, the env schema in private/account/src/types/env.ts (unset means the provider button is hidden and its start answers 404); tests first: the deploy test expects the new names per region, and the env schema parses an unset provider as off. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_deploy_set_account_worker_secrets.py` rc 0, `npx tsx scripts/gates/check-builder-env-contract.ts` rc 0 and `npm run check:ci-bws-map` rc 0.
  Needs: none
    (ticked) 2026-12-03T12:45:10Z by d778be9d: L8 secret names per region landed in 77d70b1771 (set_account_worker_secrets, secret-supply, deploy_bench, bws map with 36 names); the env schema lines landed with L5 in a746f1b8e9; deploy tests 107 passed rc 0
- [x] L9 [writer] Portal per D6 and D7: provider buttons and the host line on private/account/web/src/pages/Login.tsx, SsoContinue.tsx, the linked-identities card in Settings.tsx (private/account/web/src/components/identity/LinkedIdentities.tsx), the `identity` namespace in i18n/config.ts and en/identity.json, en/auth.json and en/settings.json keys; tests first: only configured providers render, the continue page POSTs once, unlinking the last identity is disabled, and the login page shows its host. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/identity-login.test.tsx` rc 0.
  Depends on: L4.
  Needs: none
    (ticked) 2026-12-03T12:43:31Z by d778be9d: L9 portal sign-in UI landed in dca405285e: provider buttons, SsoContinue, the link card; identity-login 16 tests and three web suites rc 0 on the landed tree
- [x] L10 [writer] Docs and translations for phases 0-1: packages/www/src/content/docs/en/single-sign-on.md (new: social sign-in, linking, the credential lock, org-bound sessions) and account-security.md (linked identities), then the new en keys of identity.json, auth.json, settings.json, cli.json and the pages into the 12 other locales through the naturalization pipeline (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: F14, L7, L9.
  Needs: none
    (ticked) 2026-12-10T12:42:19Z by d778be9d: L10 already landed: en single-sign-on.md (2629de729c 83d343424b 47659c6c80) and 12 locales (5ee8d9e984 dfd4c2bd9c 6d9de5de81); i18n checks rc 0; claims match session.service.ts, github.ts, local-factor.ts, constants.ts commit:5ee8d9e984
- [ ] LB1 [live] On bench eu with the branch deployed and the bench OAuth clients of Operator steps 1 to 6 set: a new account signs up with each of Google, GitHub, Microsoft and GitLab; an existing account links Google only after a mailbox code; a GitHub account under the minimum age is refused; a Google session's attempt to add a password answers `LOCAL_FACTOR_REQUIRED`; the session ends after the cap via the clock seam. Accept: the response bodies, the event rows and screenshots recorded in the box tick.
  Depends on: L8, L10, LB0.
  Needs: bench-deploy

### Phase 2: per-org OIDC, verified domains, JIT, break-glass, amr (2 to 3 weeks)

- [x] O1 [writer] `org_sso_connections` per D9 (migration `NNNN_identity_org_connections.sql`), the secret sealing under `ACCOUNT_SSO_SECRET_KEK_<REGION>` (env.ts, `SUFFIXED_PREFIXES`), private/account/src/services/identity/connection.service.ts and routes/org-identity.ts (`/portal/org/identity/connections`); tests first: a member and an admin without a local factor answer 403, the secret reads back as its last 4 characters only, the sealed column does not decrypt with a config CEK, a Google or Microsoft issuer without a pinned tenant is refused, discovery runs through `safeFetch`, and each change writes one `org.sso.connection_*` event. Accept: `cd private/account && npx vitest run tests/integration/identity-org-connection.test.ts` rc 0.
  Depends on: L1, L2, F11.
  Needs: none
    (ticked) 2026-12-03T20:06:39Z by d778be9d: commit:eff9a25e6d (private/account 8057565d, in the committed gitlink) lands org_sso_connections, the KEK-sealed secret, connection.service.ts and routes/org-identity.ts; accept: cd private/account && npx vitest run tests/integration/identity-org-connection.test.ts rc=0 (21 passed)
- [x] O2 [writer] Org SSO sign-in per D6 and D9: `/account/login/<org-login-slug>` and `/auth/sso/:connection/start` and `/callback` in private/account/src/routes/sso.ts, sessions bound with `oidc` and the connection; tests first: a token from another Entra tenant is refused, a Google token without the pinned `hd` is refused, an unknown slug answers the same page as a known one (no org name before auth), the session's org is the connection's org, and an email outside the verified domains links only an existing member. Accept: `cd private/account && npx vitest run tests/integration/identity-org-sso-signin.test.ts` rc 0.
  Depends on: O1, L4.
  Needs: none
    (ticked) 2026-12-04T19:00:46Z by d778be9d: tick-proven: commit:2b7813a01bc8 landed with Plan-Box clauses=all; 1 accept command(s) recorded rc 0 in private/account@7f03d37e
- [x] O3 [writer] Verified domains per D10 (migration `NNNN_identity_org_domains.sql`, services/identity/domain.service.ts, the daily re-check in entry/cloudflare.ts); tests first with a stub DNS: the exact-name TXT verifies, a record on a parent or child name does not, `github.io` (PSL private section) and `gmail.com` are refused, two orgs verify the same domain, a lapsed record suspends the connections that rely on it and a restored one resumes them. Accept: `cd private/account && npx vitest run tests/integration/identity-org-domains.test.ts` rc 0.
  Depends on: O1.
  Needs: none
    (ticked) 2026-12-06T04:41:21Z by d778be9d: commit:5e172f24ad cd private/account && npx vitest run identity-org-domains.test.ts rc 0 (24 passed); the private/account commit carries the Plan-Box
- [x] O4 [writer] Company-managed JIT per D10: `users.managed_by_org_id` (migration `NNNN_identity_managed_users.sql`), JIT through the atomic seat claim (#34e86ad5), the trial cap, the partner SSO cap, the inactivity suspension in the scheduled handler; tests first: an email at a verified domain joins, one outside is refused, a JIT user cannot accept another org's invitation or set a password before a mailbox code, the seat cap and the trial cap refuse the next JIT user, and 30 days without an SSO sign-in suspends the membership. Accept: `cd private/account && npx vitest run tests/integration/identity-jit.test.ts` rc 0.
  Depends on: O2, O3, F13.
  Needs: none
    (ticked) 2026-12-06T04:41:24Z by d778be9d: commit:228583374602073d cd private/account && npx vitest run identity-jit.test.ts rc 0 (14 passed)
- [x] O5 [writer] Back-channel logout and the sid check per D9 in routes/sso.ts and org-gate.ts; tests first: a valid logout token ends the sessions with that `idp_sid` at once (the next gated request answers 401), a logout token with a nonce or a wrong audience is refused, and a local session is untouched. Accept: `cd private/account && npx vitest run tests/integration/identity-backchannel-logout.test.ts` rc 0.
  Depends on: O2.
  Needs: none
    (ticked) 2026-12-06T04:41:27Z by d778be9d: commit:7e8480b32c cd private/account && npx vitest run identity-backchannel-logout.test.ts rc 0 (12 passed)
- [x] O6 [writer] IdP MFA opt-in per D11: `trust_idp_mfa`, the `amr` record on the session, the 2FA-requirement read (PLAN-org-security-levels.md D4 when landed, else a stub reader in org-gate.ts); tests first: with the opt-in off an `amr` of `mfa` counts for nothing, with it on it satisfies ordinary sign-in, and elevation, a sensitive token scope, a connection change and an owner action still answer `LOCAL_FACTOR_REQUIRED`. Accept: `cd private/account && npx vitest run tests/integration/identity-idp-mfa.test.ts` rc 0.
  Depends on: O2, L7.
  Needs: none
    (ticked) 2026-12-06T04:41:30Z by d778be9d: commit:611301d81a cd private/account && npx vitest run identity-idp-mfa.test.ts rc 0 (9 passed)
- [x] O7 [writer] Break-glass per D11 in services/identity/break-glass.service.ts and org-gate.ts; tests first: the owner's local factor passes an enforcing org's gate, an admin's does not, only the owner can disable break-glass, and each use mails every admin and the security contact. Accept: `cd private/account && npx vitest run tests/integration/identity-break-glass.test.ts` rc 0.
  Depends on: O2.
  Needs: none
    (ticked) 2026-12-06T04:41:33Z by d778be9d: commit:60f34344ab cd private/account && npx vitest run identity-break-glass.test.ts rc 0 (10 passed)
- [x] O8 [writer] Portal per D9 and D10: private/account/web/src/pages/OrgIdentity.tsx with its route and nav entry, components/identity/ConnectionForm.tsx (write-only secret, last 4 shown, pinned tenant), DomainList.tsx (TXT name and token, state), the IdP MFA switch, English keys in en/identity.json; tests first: a member sees the page read only, the secret field never renders a stored value, and a lapsed domain shows its suspended connections. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/identity-org-page.test.tsx` rc 0.
  Depends on: O1, O3.
  Needs: none
    (ticked) 2026-12-06T04:41:36Z by d778be9d: commit:883d7036ba cd private/account/web && npx vitest run identity-org-page.test.tsx rc 0
- [x] O9 [writer] Keycloak e2e: private/account/e2e/fixtures/keycloak/ (a realm export with two users and two groups, started as a container by the e2e setup) and private/account/e2e/tests/31-sso/org-oidc.spec.ts: an org connects Keycloak, verifies a domain through the TXT stub, a JIT user signs in through the org URL, and back-channel logout ends the session. Accept: `cd private/account/e2e && npx playwright test tests/31-sso/org-oidc.spec.ts` rc 0.
  Depends on: O4, O5, O8.
  Needs: none
    (ticked) 2026-12-07T16:48:24Z by d778be9d: spec landed in private/account b8e81372 08ac7312 a044df8e; account_e2e --grep @sso rc 0, 3 passed against a real Keycloak (bare npx playwright needs the harness env)
- [ ] O10 [writer] Docs and translations for phase 2: single-sign-on.md (org connections, the login URL, verified domains, JIT and company-managed users, IdP MFA, break-glass) and the new keys and page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: O8.
  Needs: none
- [ ] LB2 [live] On bench eu with the branch deployed and the Zitadel free-tier connection of Operator step 7 on a PROFESSIONAL org: the TXT record verifies, a JIT user signs in through the org URL, the owner's break-glass works, a Zitadel back-channel logout ends the session. Accept: the response bodies, the event rows and screenshots recorded in the box tick.
  Depends on: O9, O10, LB1.
  Needs: bench-deploy

### Phase 3: enforcement, SCIM 2.0 and group mapping (2 weeks)

- [x] E1 [writer] Enforcement per D11 (`org_identity_settings`, migration `NNNN_identity_org_settings.sql`): turning on revokes the members' config tokens and the CLI and API tokens minted from non-SSO sessions for that org; the gate refuses a non-SSO session except break-glass; turning off needs the owner in an SSO session with a local factor; the frozen state from F11 holds; tests first: each refusal and revocation is counted, a token minted from an SSO session survives, and an admin cannot turn it off. Accept: `cd private/account && npx vitest run tests/integration/identity-enforcement.test.ts` rc 0.
  Depends on: O2, O7, F11.
  Needs: none
    (ticked) 2026-12-31T11:13:05Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-enforcement.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] E2 [writer] SCIM tokens and Users per D12: `org_scim_tokens` (migration `NNNN_identity_scim.sql`, hashed, `rdc_scim_` prefix), routes/scim.ts `/scim/v2/Users`; tests first: a token of one org cannot read another org's users, an add over the seat cap or the daily limit answers 409 SCIM `tooMany`, no invite mail is sent, DELETE calls `offboardOrgMember`, a `CONFIG_SAFETY_NET` 409 suspends the membership and answers a non-2xx SCIM error and alerts the owners, and the owner and the last two admins cannot be changed or removed. Accept: `cd private/account && npx vitest run tests/integration/identity-scim-users.test.ts` rc 0.
  Depends on: E1.
  Needs: none
    (ticked) 2026-12-31T11:13:08Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-scim-users.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] E3 [writer] SCIM Groups and group mapping per D12: `/scim/v2/Groups`, `org_group_mappings`, the sign-in and SCIM paths setting teams; tests first: a mapped group adds the team, removing the group removes it, a mapping that would demote the last two admins is refused, and the daily digest lists each change once. Accept: `cd private/account && npx vitest run tests/integration/identity-scim-groups.test.ts` rc 0.
  Depends on: E2.
  Needs: none
    (ticked) 2026-12-31T11:13:12Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-scim-groups.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [ ] E4 [writer] Portal per D11 and D12: components/identity/Enforcement.tsx (the switch, the revocation preview count), ScimTokens.tsx (shown once), GroupMappings.tsx, the suspended badge on Team.tsx, English keys; tests first: the enforcement switch shows the count before confirm, a SCIM token is shown once, and a suspended member shows its badge. Accept: `cd private/account/web && npx vitest run src/pages/__tests__/identity-enforcement.test.tsx` rc 0.
  Depends on: E1, E3.
  Needs: none
- [ ] E5 [writer] Keycloak SCIM e2e in private/account/e2e/tests/31-sso/scim.spec.ts: a SCIM client adds two users and a group, the group maps to a team, a removal of a store key holder suspends instead of removing. Accept: `cd private/account/e2e && npx playwright test tests/31-sso/scim.spec.ts` rc 0.
  Depends on: E3, O9.
  Needs: none
- [ ] E6 [writer] Support recovery runbook per D11 at private/account/docs/runtime/sso-support-recovery.md and the docs and translations for phase 3: single-sign-on.md (enforcement, SCIM, group mapping, frozen enforcement on downgrade), the new keys and page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: E4.
  Needs: none
- [ ] LB3 [live] On bench eu with the branch deployed on a BUSINESS org with the Zitadel connection: enforcement on ends a member's password session and CLI token for that org; a Zitadel SCIM push adds a user and a group mapped to a team; removing the store's second key holder suspends the membership with the owner alert; a lapse through `revertOverdue` leaves enforcement on and pauses SCIM. Accept: the response bodies, the CLI output, the event rows and screenshots recorded in the box tick.
  Depends on: E5, E6, LB2.
  Needs: bench-deploy

### Phase 4: dedicated-instance SAML and LDAP (1 to 2 weeks)

- [x] H1 [writer] SAML per D13 in private/account/src/services/identity/saml.service.ts over `@node-saml/node-saml` (declared in private/account/package.json, lockfile through `npm run pins -- lockfiles private/account`), mounted only from routes/on-premise-index.ts; tests first: an unsigned assertion, a wrong audience, a replayed assertion id and a mismatched `InResponseTo` are each refused, and a test asserts the Cloudflare entry's import graph contains neither `@node-saml/node-saml` nor `ldapts`. Accept: `cd private/account && npx vitest run tests/integration/identity-saml.test.ts tests/unit/identity-bundle-scope.test.ts` rc 0 and `npm run check:ci-lockfile` rc 0.
  Depends on: E1.
  Needs: none
    (ticked) 2026-12-31T11:13:16Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-saml.test.ts rc=0 (run within one call); tests/unit/identity-bundle-scope.test.ts rc=0; npm run check:ci-lockfile rc=0; all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] H2 [writer] LDAP per D13 in services/identity/ldap.service.ts over `ldapts`, on-premise only; tests first against a stub server: plain ldap without StartTLS is refused, a filter injection in the username is escaped, a wrong password is refused, and a user found binds and is bound to the org. Accept: `cd private/account && npx vitest run tests/integration/identity-ldap.test.ts` rc 0.
  Depends on: H1.
  Needs: none
    (ticked) 2026-12-26T08:11:40Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-ldap.test.ts rc=0 (run within one call)
- [x] H3 [writer] Deployment scope per D13: identities on an on-premise instance carry the deployment id and never link to a shared-region identity; tests first: a shared-region identity key presented on a dedicated instance creates no link. Accept: `cd private/account && npx vitest run tests/integration/identity-deployment-scope.test.ts` rc 0.
  Depends on: H1.
  Needs: none
    (ticked) 2026-12-31T11:13:20Z by d778be9d: landed commit:5acda5a9dc; (private/account) npx vitest run tests/integration/identity-deployment-scope.test.ts rc=0 (run within one call); all of it again on 2026-12-31 at 0b4e8abb14: 27 files of account tests 2115/988/68 passed over account, web and cli, drizzle-kit check, typecheck:web, check:ci-cli-contract, check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-lockfile, each rc=0
- [x] H4 [writer] Docs and translations for phase 4: single-sign-on.md (dedicated instances: SAML, LDAP, deployment-scoped identities) and private/account/docs/enterprise.md's sign-in section, the new keys and page into the 12 other locales (sonnet), hashes locked. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-completeness` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-prose-style` rc 0.
  Depends on: H2, H3.
  Needs: none
    (ticked) 2026-12-31T11:49:05Z by d778be9d: landed commit:ab638bd85b; check:ci-i18n-hashes, -completeness, -www-translation-freshness, check:ci-prose-style, each rc=0 on 2026-12-31 at b888fd233f; the sections on SAML, LDAP and own servers exist in every language
- [ ] LB4 [live] A local on-premise container (private/account/Dockerfile, the on-premise entry) beside the Keycloak fixture: a SAML sign-in and an LDAP sign-in each bind a session to the instance's org, and the shared-region bundle built from the same tree carries neither library. Accept: the sign-in bodies, the bundle grep output and the container logs recorded in the box tick.
  Depends on: H4.
  Needs: none
- [x] LP-bench [live] Deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) once LB0-LB3 hold, and record the account smoke on that tree. Accept: `live_proof record` VERIFIED.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:49Z by d778be9d: tick-proven: live-proof lp-a32e85da8b75 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Operator steps

Each step names who acts: `lead-in-browser` (the lead drives the operator's signed-in browser through Claude in Chrome, with the operator present) or `operator-only` (needs the operator's own account, payment or legal identity). No secret value is pasted into a chat or a commit; each lands in bws by name.

1. lead-in-browser: Google Search Console verification of rediacc.com and rediacc.cloud (both are authorized domains for the Google OAuth client), through the DNS TXT method on the Cloudflare zones.
2. operator-only: the Google Cloud OAuth client (web), consent screen and brand verification under the company's Google account; redirect URIs per region and bench.
3. lead-in-browser: the GitHub OAuth App under the organization (one app takes up to 10 callback URLs: three regions and three bench regions fit).
4. operator-only: the Microsoft Entra app registration, multitenant plus personal accounts; publisher verification is optional and stays off unless the operator chooses it.
5. lead-in-browser: the GitLab group application (OIDC scopes `openid`, `email`, `profile`).
6. lead-in-browser: the bws secrets OAUTH_{GOOGLE,GITHUB,MICROSOFT,GITLAB}_CLIENT_{ID,SECRET}_{EU,US,ASIA} and _BENCH_{EU,US,ASIA}, and ACCOUNT_SSO_SECRET_KEK_{EU,US,ASIA} plus the bench three, generated locally and written through `bws_env`; then box L8 adds the names to .ci/config/bws-secret-map.json.
7. lead-in-browser: the Zitadel free-tier instance for bench (one org, two users, two groups, a SCIM client); the Keycloak container for e2e needs no operator step.

## Done elsewhere (prerequisites, not boxed)

- #9143c719 (ASKED:2026-12-03T08:36Z): sign-up opens no session until the mailbox is proven and records `email_proven_at`; L4 and O4 read that column.
- ec3805426d: member offboarding with credential revocation (`offboardOrgMember`), which E2 calls.
- #34e86ad5: the atomic seat claim, which O4 and E2 use; a box that finds it missing records it in its tick rather than fixing it here.

## Non-goals

Apple sign-in (R1). SAML or LDAP on the shared regions (R5). Routing a login by the email's domain (D6). A paid identity broker (Auth0, WorkOS, Okta CIC) or any paid IdP feature (R1). Per-team connections, and SCIM for partner customer orgs.

## Open rulings

1. Session lifetime cap for an SSO or social session (N hours from `signed_in_at`, D1). DEFAULT: 12 hours; a local session keeps today's refresh life.
2. JIT inactivity (N days without an SSO sign-in before a company-managed member is suspended, D10). DEFAULT: 30 days.
3. GitHub account minimum age (D7). DEFAULT: 7 days.
4. SCIM daily add limit per org (D12). DEFAULT: 500 adds a day, beside the seat cap.
5. What a downgrade or lapse does to enforcement and SCIM (D5). DEFAULT: a self-serve downgrade below a configured feature is refused; a lapse freezes enforcement on (only the owner, in an SSO session with a local factor, turns it off), pauses SCIM and admits no new connection or domain.
6. A local session in a member of several orgs (D1). DEFAULT: it binds one org at a time and `POST /portal/org/switch` re-binds it, refused into an org that enforces SSO.

## Risks

1. Binding sessions to one org signs every user out once at deploy (D1); the sign-in after it is the only cost, and bench proves it first (LB0).
2. The org-gate sweep (F4 to F7) touches about 37 route files; a call site missed would keep the cross-org reach, which is why F7's gate counts sites rather than trusting the sweep.
3. A Microsoft `common` sign-in admits any tenant; it stays social only, and an org connection without a pinned tenant is refused at save (O1).
4. Lowering a member's access through SCIM can strand a config store; the `CONFIG_SAFETY_NET` path suspends instead of removing (E2).
5. The shared files with PLAN-org-security-levels.md (session.service.ts, auth.ts, org.service.ts) need serial landing; a conflict shows at the cherry-pick, never as a silent overwrite.
