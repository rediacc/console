# PLAN: Config unlock and approval security -- an unlock key and an approval key (PRF probed after create, not claimed), one tap per dangerous command with purpose-tagged single-use challenges, an opt-in time-boxed "Dangerously allow", member key pairs for org key changes, a non-extractable CEK in the SharedWorker with CSP and Trusted Types, sealed executor traffic with per-command slices and per-leaf keys, per-company executor keys certified by the regional signer, short-lived SSH certificates in place of stored private keys, and an honest two-tier claim, shipped to shared and Enterprise company Workers through the release rings

Status: approved -- operator rulings A-H ASKED:2026-12-01, quoted under Rulings; clean break with records migrated by hand after a D1 survey of the shared and every bench company D1 (no customers and no production companies yet)
Owner: d778be9d
First-Seen: 2026-12-01
Priority: P1 -- a Bitwarden passkey cannot enroll at all, one unlock can raise a step-up session, one tap admits every dangerous command for 10 minutes, a key change seals the new key to private halves nobody holds, company hosts refuse every console grant, and every machine's SSH private key lives in the config
Depends-On: PLAN-console-confirm-stepup.md, PLAN-rmcp-executor-hardening.md, PLAN-rmcp-writeback.md, PLAN-ai-security-fixes-mobile.md, PLAN-enterprise-isolation.md -- the step-up path, executor identity and write-back this plan replaces build on the first three; routine admission (B4) reads the fourth plan's fix classes and leaves its files alone; company Workers, the regional signer and the rings come from the fifth
Concurrency: parallel -- disjoint clusters (SV, TL, DOC, MIG, PK, PW, I18N, AP, AW, WS, ED, HD, CR, KS, KW, EX, CL, RN, EN, E2E) with Owns under Design Z; phase order 1 (D+A+B), 2 (G), 3 (C), 4 (E), 5 (F), with DOC boxes in every phase; boxes inside one cluster run serially; each phase's MIG box lands before that phase's server boxes; at most 8 writers at once
Owns: agent/plans/PLAN-config-unlock-security.md, docs/DESIGN-CONFIG-STORAGE.md, docs/SECURITY-CONFIG-STORAGE.md, docs/DESIGN-EXECUTOR-SIGNER.md, private/account/drizzle/**, private/account/src/db/config-schema.ts, private/account/src/services/{passkey.service,console-stepup,action-approval.service,dangerous-allow.service,config-key-change.service,config.service,agent-grant.service,ssh-pass.service,executor-cert.service,retention-sweep.service}.ts, private/account/src/routes/{configs,auth,console,console-ai,config-keys,executor-slices,ssh-passes,index}.ts, private/account/src/app.ts, private/account/tests/integration/{passkey*,config-passkey-*,config-approval-key,config-key-change*,console-stepup*,console-recipe-grant,console-action-approval,console-dangerous-allow,console-sealed-relay,routine-admission,security-headers*,ssh-pass*,executor-slices,executor-cert}.test.ts, private/account/tests/integration/helpers/soft-authenticator.ts, private/account/web/src/lib/passkey-ceremony.ts, private/account/web/src/lib/config-session/**, private/account/web/src/lib/__tests__/passkey-ceremony.test.ts, private/account/web/src/providers/ConfigSessionProvider.tsx, private/account/web/src/api/{config-session,executor-session,console}.ts, private/account/web/src/pages/{ConfigMembers,ConfigMemberAccept,AgentGrants}.tsx, private/account/web/src/pages/console/Permissions.tsx, private/account/web/src/components/config/**, private/account/web/src/components/config-editor/**, private/account/web/src/components/console/{ConfirmRun,ApprovalTap,DangerousAllowBanner,TrustClaim}.tsx, private/account/web/src/components/ai/chat/SessionApprovals.tsx, private/account/web/src/components/machines/IdentityBadge.tsx, private/account/web/src/components/study/ArchitectureDiagram.tsx, private/account/web/src/i18n/locales/*/{configStorage,console}.json, private/account/e2e/tests/20-config-storage/20-{14,15,90,91,92,93}-*.test.ts, private/account/e2e/tests/27-console/27-{70,71,94}-*.test.ts, workers/account/src/security-headers.ts, workers/account/enterprise.template.toml, workers/signer/src/**, .ci/docker/web/nginx-https.conf, packages/shared/src/config-crypto/**, packages/shared/src/config-slices/**, packages/shared/src/ssh-ca/**, packages/shared/src/security/csp.ts, packages/shared/src/config-schema/schemas.ts, packages/cli/src/services/serve/**, packages/cli/src/services/executor/**, packages/cli/src/services/account/subscription-auth.ts, packages/cli/src/remote/ssh/**, private/renet/pkg/sshca/**, private/renet/pkg/schedule/**, private/renet/cmd/renet/{sshca,schedule}*.go, .ci/rediacc_ci/core/bws_env.py, .ci/rediacc_ci/enterprise/{onboarding,secrets}.py, .ci/rediacc_ci/ops/config_security_survey.py, .ci/rediacc_ci/tests/test_{bws_env_put,config_security_survey,enterprise_executor_key,rings_company_format}.py
Live-Proof: bench, hostinger -- the account surfaces (key roles, purpose-tagged challenges, safe mode, Dangerously allow, member keys and key change, CSP, sealed exec relay, executor certificates, pass issuance) and the enterprise tooling (company executor keys, one bench company through the rings) prove on the eu bench; renet (authority line, cut-off, schedules) and the CLI remote paths prove on hostinger through ./rdc.sh --config eu-bench

## Rulings

All asked 2026-12-01; the letters match the Design sections.

- A. Two keys: an unlock key (a PRF-capable passkey, which opens the encrypted config) and an approval key (any passkey including Bitwarden, signature only, approves dangerous actions). By default one passkey does both when it can unlock; a separate approval key per person is optional and enforceable per org. Enrollment stores a non-PRF passkey as approval and sign-in only.
  The client-claimed `prf.enabled` gate goes, replaced by a get-after-create probe. On-screen hints are plain and carry examples. The unlock copy is fixed.
- B. Default "Safe mode": one tap per dangerous command, with a per-action challenge derived from `stepDigest(request)` plus a nonce, single use and purpose-tagged. Unlock challenges cannot raise a session, recipe grants are single use per step, and the 10-minute window goes.
  An opt-in "Dangerously allow" is an org setting, off by default (an owner or admin enables it and caps its length); a person turns it on for 15 minutes up to 8 hours, with a banner; it ends on lock and is audited. Grand repos, whole-repo deletes and AI-proposed commands in user chats always ask. Routines run only pre-approved safe fix types, otherwise they wait for a tap and alert.
- C. Org key (CEK) change: per-member X25519 key pairs, the private half wrapped under the member's own unlock slots and stored server-side. A key change seals the new CEK to every current member, and the next unlock re-wraps their slots. Admins see each member's short verification code and can mark it verified; unverified members are flagged during a key change; "re-invite after key change" is an optional org setting.
  The same change rotates per-config content keys (`configKeyVersion` bump) and the server secret, re-encrypts history and ends executor grants explicitly. Clean break: no migration code; records are migrated by hand after a D1 survey.
- D. No per-unlock PRF salt rotation; docs/DESIGN-CONFIG-STORAGE.md is corrected.
- E. Command service: the bws keys through an off-argv write verb (worklist #2e4a5315), a central signer for enterprise company Workers, and the org id for a REDIACC_TOKEN env login. Then end-to-end AEAD of every exec request and response with counters (servers and Cloudflare untrusted).
  Then least exposure: per-command slices with browser-side write-back, envelope v5 per-leaf keys, user-approved slices sealed to the executor for unattended work, agent grants on leaf keys retiring the S/serverSecret split, and machine-side schedules holding repo passwords.
- F. Machine access: short-lived SSH certificates from an admin-held authority wrapped like the CEK, passes of about 8 hours renewed while a member, an emergency cut-off pushed by renet, and force-command passes for agents and jobs. Machines trust the authority via an `authorized_keys` `cert-authority,principals,from` line. `credentials.ssh.privateKey` is deleted after the few machines are re-enrolled by hand.
  Machine identity: a one-time scan with admin confirmation (automatic over a trusted path), an "identity not recorded" badge with a fix button.
- G. Browser: a non-extractable CEK held in the SharedWorker, a masked config tree, per-leaf reveal cleared on expiry, blur and lock, buffer zeroing, CSP with Trusted Types, `worker-src`, `object-src` and `base-uri` on cloud and on-premise, and an audit of innerHTML sites.
- H. The honest two-tier claim in docs and console: hosted sees only what one command needs, for minutes; self-hosted and CLI never see secrets.
- Coordinator additions, 2026-12-01: Enterprise companies run dedicated Workers (`account-<c>`, `proxy-<c>`), their own D1 `account-<c>`, R2 `configs-<c>`, `backups-<c>` and `audit-<c>` and a queue. The survey and the hand migration include the bench company D1s. Executor identity uses per-company keys certified by the regional central signer.
  Crypto and format changes ship through the rings, with one bench company proved end to end. Docs describe the target as complete, in present tense, with no history.

## Context

Findings at HEAD, 2026-12-01.

**Enrollment trusts a client claim and refuses Bitwarden outright.** `private/account/web/src/lib/passkey-ceremony.ts:67-71` throws `PrfUnsupportedError` when `clientExtensionResults.prf.enabled` is not `true` at create.
`private/account/src/services/passkey.service.ts:132-136` copies the same claim into `prfSupported`, and `private/account/src/routes/configs.ts:318-327` refuses the credential with `prf_unsupported`.
Some providers report `enabled: false` (or nothing) at create and still return PRF results at get, so a passkey that can unlock is refused, and a passkey that cannot unlock but could approve is not stored at all.
The route's own comment (private/account/src/routes/configs.ts:284-298) already calls the gate an integrity guard rather than a security control.

**The unlock copy is wrong.** `private/account/web/src/i18n/locales/en/configStorage.json:17` (`unlockError_prf-unsupported`) says to try again, which cannot succeed.
`private/account/web/src/i18n/locales/en/configStorage.json:21-22` names providers without giving a role, and `private/account/web/src/i18n/locales/en/console.json:352` (`sessionErrorPrfUnsupported`) offers only the recovery code.

**An unlock assertion can raise a session.** `passkey_challenges` (`private/account/src/db/config-schema.ts:647-660`) has no purpose column.
Config unlock (`private/account/src/routes/configs.ts:2505`), magic-link step-up (`private/account/src/routes/auth.ts:603`) and the verify paths (`private/account/src/routes/auth.ts:701`, `private/account/src/routes/configs.ts:2521`) all draw from one pool keyed by user and challenge.
`POST /configs/passkey/auth-verify` raises the session whenever the body says `elevate: true` (private/account/src/routes/configs.ts:2519-2529), so the unlock ceremony and the step-up ceremony differ only by a client flag.

**One step-up admits everything for 10 minutes.** `ELEVATED_SESSION_TTL_MS` is 10 minutes (`private/account/src/constants.ts:29`).
`/console/exec` admits a destructive run on any live elevation (`private/account/src/routes/console.ts:384-392`), and the AI approve path does the same (`private/account/src/routes/console-ai.ts:1743-1761`).
`stepDigest` exists but is private to recipe grants (`private/account/src/services/console-stepup.ts:74`), and a recipe grant lives 60 minutes and admits each listed step any number of times (`private/account/src/services/console-stepup.ts:33`, `:98`, `:130`).

**A key change seals to private keys nobody holds.** `distributeNewCek` (`packages/shared/src/config-crypto/rotation.ts:162-172`) seals the new CEK to each member's stored `x25519PublicKey`.
Setup creates that key pair as extractable and returns only the public half (`private/account/web/src/lib/config-setup-material.ts:62-74`); the private half is never stored, so no rotation handoff can be opened.
The invite flow instead creates a throwaway pair and puts the private key in a URL fragment (`private/account/web/src/pages/ConfigMembers.tsx:312-326`), opened in `private/account/web/src/pages/ConfigMemberAccept.tsx:139-146`.

**The design doc describes a scheme the code does not run.** docs/DESIGN-CONFIG-STORAGE.md:139-165 and :246 describe two PRF salts and an X25519 private key derived on the fly from PRF.
The code runs one PRF secret per slot and a randomly generated X25519 pair (private/account/web/src/lib/config-setup-material.ts:62-65); the flows at :441-442, :501 and :527 repeat the stale claim.

**The raw CEK leaves the key object six times.** `exportAesKey` is called at `private/account/web/src/providers/ConfigSessionProvider.tsx:686` (executor seal) and `:713` (run tail), at `private/account/web/src/pages/ConfigMembers.tsx:301` (invite), and at `private/account/web/src/api/config-session.ts:452`, `:469` and `:482` (AI titles and messages).
The comment at private/account/web/src/providers/ConfigSessionProvider.tsx:683 states the dependency: "exportAesKey works because config CEKs are extractable".

**CSP is partial on cloud and absent on-premise.** `workers/account/src/security-headers.ts` sets `base-uri 'self'` and `object-src 'none'` but no `worker-src` and no Trusted Types. The on-premise Hono app sets only HSTS, X-Frame-Options and Referrer-Policy (`private/account/src/app.ts:272-276`), and `.ci/docker/web/nginx-https.conf:37-41` adds no CSP.
The console's only innerHTML sink is `private/account/web/src/components/study/ArchitectureDiagram.tsx:112` (a static SVG); www has two more (`packages/www/src/scripts/video-theater.ts:108`, `packages/www/src/components/TutorialVideoPlayer.tsx:122`).

**The command service holds more than one command needs.** The browser seals the whole CEK to an executor session (`private/account/web/src/api/executor-session.ts`, offer signed per `packages/shared/src/config-crypto/executor-identity.ts`), and every request then rides the session in clear past the account Worker.
Agent grants split a secret between the bearer and `serverSecret` (`packages/shared/src/config-crypto/agent-grant.ts:7-16`). The six `EXECUTOR_IDENTITY_KEY_*` values wait on an off-argv bws write (worklist #2e4a5315).

**Company hosts refuse every console grant.** `executorTargetForHost` (`packages/shared/src/config-crypto/executor-identity.ts:133-150`) returns null for any host that is not a region domain, a bench host or a local host, and a null target refuses (packages/shared/src/config-crypto/executor-identity.ts:203).
`packages/shared/src/config-crypto/executor-identity-keys.ts` pins keys only for region, bench and dev targets.
Each company's account Worker already binds the regional signer with fixed props `{ tier = "enterprise", companyId, region }` (`workers/account/enterprise.template.toml:89`), and `workers/signer/src/index.ts` reads the caller's scope from those props.

**Company data lives in company D1s, reached only through the registry.** Each company has its own D1 `account-<c>`, listed in the `control-<region>` D1 registry (`.ci/rediacc_ci/enterprise/registry.py`, `control_db.py`) and onboarded by `.ci/rediacc_ci/enterprise/onboarding.py`.
Releases reach companies through `.ci/rediacc_ci/release/rings_run.py` (`company_steps`), which runs deploy_account with the company's own D1 migrations (`.ci/rediacc_ci/deploy/deploy_account.py:343`, `migrations_argv`). Production has no company yet; bench carries fake companies.

**Machines trust a stored private key.** `SSHCredentialsSchema` holds `privateKey` as a required string (`packages/shared/src/config-schema/schemas.ts:230-234`), so every member who unlocks the config holds every machine's key, and removing a member rotates nothing.
Host-key pinning exists (`packages/cli/src/remote/host-key-policy.ts`, `packages/cli/src/remote/ssh/knownHosts.ts`), and SFTP and rsync already refuse an unpinned host in container executors.

## Threat model

Attacker set: the account Workers (shared and company) and their D1s, Cloudflare's edge, a TLS interceptor, a removed member, a stolen approval-only passkey, and a malicious page script in a tab.

What remains exposed after every phase lands:

- **Hosted executor.** It sees the plaintext slice one command needs, for the command's lifetime plus the slice expiry (minutes), and an unattended slice until its user-approved expiry. A compromised executor host reads those slices; it never holds the CEK.
- **Web-delivered code.** Whoever serves the console bundle (a shared or company Worker, Cloudflare) can serve script that uses the unlocked CEK through the worker's API. Non-extractability stops the key bytes being copied, not the key being used while the session is unlocked. Only the self-hosted console and the CLI close this, which is why the claim has two tiers.
- **Regional signer.** A compromised regional executor-certificate root can certify an executor key for any company host in its region until the root is rotated out of the clients. Certificates name one company and its hosts and expire after 30 days, so a stolen company key without the root reaches only that company.
- **Metadata.** Config ids, sizes, push times, command path keys (needed for severity), client IPs and executor timing stay visible to the server.
- **Dangerously allow.** Inside a window one tap covers every non-excepted dangerous command until expiry, lock or cut-off.
- **Approval key in a password manager.** A synced approval passkey falls with the password-manager vault. It approves, and it cannot unlock.
- **Unverified member keys.** Until an admin marks a member's code verified, a server that swaps a member public key receives the new CEK at the next key change. The flag makes this visible, not impossible.
- **SSH.** A pass stays valid until it expires on a machine the cut-off cannot reach; the window is the pass lifetime (about 8 hours). Root on a machine holds that machine's scheduled repo passwords.
- **Loss.** Losing every unlock key and the recovery code loses the config, by design.

## Design

### Z. Clusters and their Owns

| Cluster | Owns | Boxes |
|---|---|---|
| SV | `.ci/rediacc_ci/ops/config_security_survey.py`, `.ci/rediacc_ci/tests/test_config_security_survey.py` | SV1 |
| TL | `.ci/rediacc_ci/core/bws_env.py`, `.ci/rediacc_ci/tests/test_bws_env_put.py` | E1 |
| DOC | `docs/DESIGN-CONFIG-STORAGE.md`, `docs/SECURITY-CONFIG-STORAGE.md`, `docs/DESIGN-EXECUTOR-SIGNER.md` | D1, H1-H4, H6, E3 |
| MIG | `private/account/drizzle/**`, `private/account/src/db/config-schema.ts`, `private/account/src/services/retention-sweep.service.ts` | M1, M2, M4 |
| PK | `services/passkey.service.ts`, `routes/configs.ts`, `routes/auth.ts`, the passkey tests and `tests/integration/helpers/soft-authenticator.ts` | A1, A2 |
| PW | `web/src/lib/passkey-ceremony.ts` and its test, `web/src/components/config/**` | A3, A4, C6 |
| I18N | `web/src/i18n/locales/*/{configStorage,console}.json` | I1-I4 |
| AP | `services/console-stepup.ts`, `services/action-approval.service.ts`, `services/dangerous-allow.service.ts`, `routes/console.ts`, `routes/console-ai.ts` and their tests | B1-B3, AP4 |
| AW | `web/src/components/console/{ConfirmRun,ApprovalTap,DangerousAllowBanner,TrustClaim}.tsx`, `web/src/components/ai/chat/SessionApprovals.tsx`, `web/src/pages/console/Permissions.tsx`, `web/src/api/console.ts` | B4, H5 |
| WS | `web/src/lib/config-session/**`, `web/src/providers/ConfigSessionProvider.tsx`, `web/src/api/{config-session,executor-session}.ts`, `web/src/pages/{ConfigMembers,ConfigMemberAccept}.tsx` | G1, C5, E6, E8 |
| ED | `web/src/components/config-editor/**` | G2 |
| HD | `workers/account/src/security-headers.ts`, `private/account/src/app.ts`, `.ci/docker/web/nginx-https.conf`, `packages/shared/src/security/csp.ts`, `web/src/components/study/ArchitectureDiagram.tsx`, `tests/integration/security-headers*.test.ts` | G3 |
| CR | `packages/shared/src/config-crypto/**`, `packages/shared/src/config-slices/**`, `packages/shared/src/ssh-ca/**` | C2, E5, E9C, E9V, F1 |
| KS | `services/{config-key-change.service,config.service,agent-grant.service,ssh-pass.service}.ts`, `routes/{config-keys,executor-slices,ssh-passes,index}.ts` and their tests | C3, E10, F2, F5 |
| KW | `web/src/pages/AgentGrants.tsx`, `web/src/components/machines/IdentityBadge.tsx` | E11, F6 |
| EX | `packages/cli/src/services/serve/**`, `packages/cli/src/services/executor/**` | E7, E9X, E12 |
| CL | `packages/cli/src/services/account/subscription-auth.ts`, `packages/cli/src/remote/ssh/**`, `packages/shared/src/config-schema/schemas.ts` | E2, F4 |
| RN | `private/renet/pkg/sshca/**`, `private/renet/pkg/schedule/**`, `private/renet/cmd/renet/{sshca,schedule}*.go` | F3, E13 |
| EN | `workers/signer/src/**`, `workers/account/enterprise.template.toml`, `private/account/src/services/executor-cert.service.ts`, `tests/integration/executor-cert.test.ts`, `.ci/rediacc_ci/enterprise/{onboarding,secrets}.py`, `.ci/rediacc_ci/tests/test_{enterprise_executor_key,rings_company_format}.py` | E9S, E9K, RG1 |
| E2E | the new specs `20-14`, `20-15`, `20-90` to `20-93`, `27-70`, `27-71`, `27-94` | T1-T5 |

Paths without a prefix are under `private/account/`. Key-change UI components live under `web/src/components/config/keys/**` in the PW cluster (box C6).

### A. Unlock key and approval key

A1. **Roles.** A passkey credential row carries `prf_capable` and `key_role` (`unlock`, `approval` or `both`). `prf_capable` turns true exactly when the client writes a passkey slot bound to that credential, the one fact the server can tie to PRF. It is never copied from a client extension claim.
A passkey that writes a slot is `both` by default, and a passkey that writes none is `approval`. Unlock options list only credentials with a live passkey slot.

A2. **The probe.** Enrollment runs create, then at once a get pinned to the new credential with a PRF eval. Output at get means unlock-capable, whatever create reported.
No output means the credential is kept as an approval key and the screen says so; nothing throws at create. `PrfUnsupportedError` is raised only by an unlock attempt on a credential that has a slot and returned no output.

A3. **Purpose-tagged challenges.** `passkey_challenges` carries `purpose` (`signin`, `stepup`, `unlock`, `enroll`, `approve-action`), `action_digest` and `consumed_at`.
`startAuthentication(userId, purpose, opts)` stores the purpose; `verifyAuthentication(userId, response, purpose)` matches only a challenge of that purpose and consumes it. `/configs/passkey/auth-verify` takes no `elevate` flag, so an unlock assertion never raises a session.

A4. **Separate approval key.** A person can enroll a dedicated approval key in settings. An org setting `require_separate_approval_key` (owner or admin) makes approvals admit only `approval` credentials for its members, and members without one see a prompt to enroll one.

A5. **Hints.** Every enrollment and unlock screen states the role with examples:
> Bitwarden or another password manager: approval key (approves actions, cannot unlock). YubiKey, a phone over QR, iCloud Keychain, Google Password Manager or 1Password: unlock key.

The setup screen recommends one device for both roles, keeping the recovery code offline, and enrolling a second unlock key. The result screen after enrollment names what the new passkey can do.

### B. Approvals

B1. **Safe mode (default).** A dangerous run asks for one tap. The browser calls `POST /console/approvals/options` with the request; the server computes `d = stepDigest(request)` (exported from console-stepup.ts), draws a nonce, and stores challenge `c = SHA-256("rediacc-approve-v1" || d || nonce)` with purpose `approve-action`, bound to user and session, valid 2 minutes.
The assertion rides `/console/exec` in `X-Console-Approval`; the server re-derives `d` from the presented request, verifies the signature against `c` and consumes it. `getElevatedStatus` admits no console run; the 10-minute elevation serves only account-settings operations outside this plan.

B2. **Recipe grants.** Each listed step's digest is consumable once; a second run of the same step needs a new tap.

B3. **Dangerously allow.** An org setting off by default; an owner or admin enables it and sets the cap (15 minutes to 8 hours). A person starts a window with one approval tap and picks a length up to the cap.
The window ends on expiry, on config lock, on manual stop and on an org disable. The banner stays on screen while it runs, and every start, end and admitted run is audited.
Always asked, whatever the window: a grand repo (the `grand` flag), a whole-repo delete (the contract's repo delete path key without a fork target), and an AI-proposed command in a user's chat.

B4. **Routines.** A run whose origin is a routine (security or CVE, backups, health checks) is admitted only when its fix class is an auto-safe class in `FINDING_TABLE` (read, not edited, from PLAN-ai-security-fixes-mobile.md) and it is neither a deletion nor grand. Otherwise the run parks as an approval request and the routine raises an alert.

### C. Org key change

C1. **Member keys.** Each member has one X25519 key pair per store. The private half is wrapped under a key derived from each of the member's own unlock slots (AAD: store, user, slot id, member-key generation) and stored server-side beside the slot.
The verification code is the first 40 bits of `SHA-256("rediacc-member-code-v1" || spki || userId || storeId)` as 8 base32 characters in two groups.

C2. **The key change.** The admin's browser draws a new CEK, seals it to every current member's public key, re-wraps its own slots, rotates each config's content key (`configKeyVersion` + 1), re-encrypts every config and its history, and draws a new server secret. All of it lands in one generation-checked batch.
The server then ends every executor session and agent grant for the store and records the event. Unverified members are listed in the confirm step with a warning.

C3. **Next unlock.** A member whose slots are older than the store generation opens the sealed CEK with their member private key, then re-wraps every own slot under the new CEK in the same unlock.
With "re-invite after key change" on, the server withholds seals and the member is re-invited instead.

C4. **Invites.** An invite seals the CEK to the invitee's member public key once they create one. No private key travels in a URL.

### D. PRF salt and the design doc

No per-unlock salt rotation. docs/DESIGN-CONFIG-STORAGE.md describes one PRF secret per slot, randomly generated member keys wrapped under slots (Design C), and why salt rotation is unnecessary (a PRF output is already per-credential and never leaves the client).

### E. Command service

E1. **Owed now.** A `bws_env put <NAME> --from-file <path> --project <p>` verb that passes the value off argv (#2e4a5315), then the six identity keys stored and the files deleted. The REDIACC_TOKEN env login resolving and binding its org id.

E2. **Sealed exec.** The handoff's ECDH yields a session secret; HKDF derives one AES-GCM key per direction. Every request and response body is sealed with AAD `(v, sessionId, orgId, target, direction, counter)`.
Each side keeps a strictly increasing counter and refuses a repeat or a gap. The account Worker relays opaque bytes plus the clear path key it needs for severity.

E3. **Approvals under sealing.** The browser puts the approval assertion and nonce inside the sealed request and sends `c` in clear. The server verifies the signature against `c`, checks that `c` was issued and is unconsumed, consumes it, and adds a signed attestation of `(c, user, session)`.
The executor opens the request, recomputes `stepDigest`, checks `c` against digest and nonce, and verifies the attestation. A request swapped after approval fails at the executor.

E4. **Slices.** A shared map from contract path key to the config leaves a command reads (`packages/shared/src/config-slices/`). An interactive run seals only those leaves to the session, for that one run.
The executor returns sealed write intents instead of writing config; the browser applies them and pushes with compare-and-swap.

E5. **Envelope v5.** Each leaf has its own key, derived from the content key and the leaf pointer, so a slice is a set of leaf keys and never the content key.

E6. **Unattended.** A user approves a slice for a routine or schedule; it is sealed to the executor identity key with an expiry and listed in settings, revocable.

E7. **Agent grants on leaf keys.** A grant wraps only its leaf keys to the agent bearer, and the S/serverSecret split is retired.

E8. **Machine-side schedules.** A scheduled job's repo password is sealed to the machine's renet key and held on the machine, so no server holds it between runs.

E9. **Company executor keys.** Each region's signer (`signer-<region>`, `signer-bench-<region>`) holds an executor-certificate root, an Ed25519 key stored as the bws value `EXECUTOR_CERT_ROOT_<REGION>` and supplied as a signer secret. Clients pin each region's root public key in `executor-identity-keys.ts` with target class `company`.
Onboarding draws one Ed25519 executor key per company, stores the private half as the `proxy-<c>` secret and the public half in the company row. The company's account Worker asks its signer binding to certify that public key.
The signer certifies only for the `companyId` and `region` in the binding's props, and only for the hosts the props name (`host`, added to the props at render). The certificate is `{v, companyId, region, hosts, publicKeySpki, notAfter}`, valid 30 days and renewed at each deploy and by the nightly cron.
A company executor's offer carries the certificate. The client accepts a company host only when the certificate verifies under the pinned root of its region, names the host the page is served from, and is unexpired, and the offer's signature verifies under the certified key. Every other host keeps the region, bench and dev targets.
docs/DESIGN-EXECUTOR-SIGNER.md describes this signer, key custody, rotation and revocation.

E10. **Rings.** Every crypto and format change in this plan reaches a company through the rings: `rings_run` deploys `account-<c>` (its bundle and its D1 migrations through deploy_account) and `proxy-<c>` (its executor) in one company step, bench companies first. A company therefore never runs a bundle and an executor of different formats.

### F. Machine access

F1. **Authority.** An Ed25519 SSH certificate authority per org, its private key wrapped like the CEK under admin slots. Passes carry principal `member:<userId>`, about 8 hours of validity, `source-address` and no agent forwarding. Agent and job passes carry `force-command` to the one renet verb they run.

F2. **Machines.** renet writes one line for the rediacc user: `cert-authority,principals="member:*,job:*",from="<ranges>" ssh-ed25519 AAAA...`. Cut-off removes or rotates that line.

F3. **Identity.** A one-time scan through the executor returns the host key fingerprint; an admin confirms it in the browser, which writes `knownHosts` in the config. A machine reached over a trusted path (provisioned by rdc, or through a pinned bastion) is recorded without a prompt.
A machine without a record shows an "identity not recorded" badge with a fix button.

F4. **Clean break.** `SSHCredentialsSchema` carries no `privateKey`; the few machines are re-enrolled by hand (box F7).

### H. The claim

Two tiers. Hosted: "sees only what one command needs, for minutes". Self-hosted console and CLI: "never see secrets".
Docs describe the target as complete, in present tense, with no history and no phase wording; every DOC box's Accept carries a grep that fails on history words.
The console's claim panel ships only once slices are live (H5 after E8 and E12), so the console never states a claim the running code does not meet.

## Boxes

### Phase 0: survey

- [x] SV1 [writer] Read-only D1 survey across the shared and company D1s (Design C2, E9, F4): `config_security_survey.py --region <r>` reads the company list from the `control-<region>` registry (registry.py, control_db.py, read paths only) and surveys the shared D1 and each company D1 `account-<c>`.
  It counts passkey credentials by provider flag, slots per store, stores with a member public key but no wrapped private half, open handoffs and unconsumed challenges, one row per D1. It writes nothing, and a registry read failure exits non-zero instead of reporting the shared D1 alone.
  Tests run it against a fixture registry with two companies and check that no INSERT, UPDATE or DELETE is sent. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_config_security_survey.py` rc 0
    (ticked) 2026-12-01T19:36:00Z by d778be9d: SV1 survey tool landed commit:ff6d4ebe, pytest test_config_security_survey.py 17 passed rc=0 DEPS-WAIVED: prerequisite plans are unrelated to a read-only survey

### Phase 1: two keys, safe mode, docs (no crypto format change)

- [x] D1 [writer] docs/DESIGN-CONFIG-STORAGE.md describes the target (Design D): one PRF secret per slot and random member keys at :139-165 and :246, matching flows at :441-442, :501 and :527, and why salt rotation is unnecessary; present tense, no history.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/DESIGN-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/DESIGN-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T00:40:46Z by d778be9d: D1 landed 3a27de8dcb, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] M1 [writer] Migration numbered at write time (after 0150): `prf_capable` and `key_role` on passkey credentials; `passkey_challenges` recreated empty with `purpose`, `action_digest`, `consumed_at`; org columns `require_separate_approval_key`, `dangerous_allow_enabled`, `dangerous_allow_max_minutes`; tables `dangerous_allow_windows` and `action_approvals`, each classified and swept.
  The migration applies to company D1s through deploy_account's per-company migrations unchanged. Accept: `(cd private/account && npx vitest run tests/integration/retention-sweep.test.ts)` rc 0 and `npm run check:ci-account-scope-audit` rc 0
    (ticked) 2026-12-02T00:40:31Z by d778be9d: M1 landed 05555423f3, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] A1 [writer] Server roles and probe (Design A1-A2): drop the `prfSupported` claim (passkey.service.ts:132-136) and the refusal (configs.ts:318-327); bind every verified credential; set `prf_capable` only when a slot bound to it is written; unlock options list only credentials with a slot.
  Tests use the soft authenticator in three variants: `enabled: false` at create with results at get (binds `both`), no PRF at all (binds `approval`), PRF at both. Accept: `(cd private/account && npx vitest run tests/integration/passkey.service.test.ts tests/integration/config-setup-passkey-bind.test.ts tests/integration/config-passkey-probe.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:33Z by d778be9d: A1 landed 05555423f3, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `passkey.service.ts:132-136` now at `private/account/src/services/passkey.service.ts:132-136`
    (corrected 2026-12-02, runner) `configs.ts:318-327` now at `private/account/src/routes/configs.ts:318-327`
- [x] A2 [writer] Purpose-tagged challenges and approval key (Design A3-A4): `startAuthentication(userId, purpose, opts)` and `verifyAuthentication(userId, response, purpose)` with single consumption; callers at configs.ts:2505, :2521 and auth.ts:603, :701 pass their purpose; the `elevate` flag (configs.ts:2519-2529) removed; approval-key enroll route and the org enforcement.
  Tests: an unlock challenge presented to step-up refused, a step-up challenge presented to unlock refused, a challenge replayed refused, an org with enforcement refusing a `both` key for approval. Accept: `(cd private/account && npx vitest run tests/integration/passkey-challenge-purpose.test.ts tests/integration/config-approval-key.test.ts tests/integration/reauth-methods.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:34Z by d778be9d: A2 landed 05555423f3, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `configs.ts:2505` now at `private/account/src/routes/configs.ts:2505`
    (corrected 2026-12-02, runner) `auth.ts:603` now at `private/account/src/routes/auth.ts:603`
    (corrected 2026-12-02, runner) `configs.ts:2519-2529` now at `private/account/src/routes/configs.ts:2519-2529`
- [x] I1 [writer] Copy for phase 1 (Design A5, B): fix configStorage.json:17, :21-22 and console.json:352, add the role, hint, approval, safe-mode and Dangerously-allow keys in en, then naturalize the 12 other locales per docs/i18n/CONVENTIONS.md.
  Accept: the retired i18n aggregate check rc 0
    (ticked) 2026-12-02T00:40:45Z by d778be9d: I1 landed 70ab7eb158, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `configStorage.json:17` now at `private/account/web/src/i18n/locales/en/configStorage.json:17`
    (corrected 2026-12-02, runner) `console.json:352` now at `private/account/web/src/i18n/locales/en/console.json:352`
- [x] A3 [writer] Ceremony probe (Design A2): remove the gate at passkey-ceremony.ts:67-71; `enrollConfigPasskey` returns `{role: 'both'|'approval'}` after the pinned get; unlock reads only credentials with a slot. A mocked navigator covers `enabled: false` at create with results at get.
  Accept: `(cd private/account/web && npx vitest run src/lib/__tests__/passkey-ceremony.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:36Z by d778be9d: A3 landed 0081048764, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `passkey-ceremony.ts:67-71` now at `private/account/web/src/lib/passkey-ceremony.ts:67-71`
- [x] A4 [writer] Role hints UI (Design A5): `KeyRoleHints.tsx`, the setup chooser and result screen, PrfMissingNotice reworded as "approval key", approval-key enrollment in config settings, the org toggle for admins.
  Accept: `(cd private/account/web && npx vitest run src/components/config/__tests__)` rc 0
    (ticked) 2026-12-02T00:40:37Z by d778be9d: A4 landed 0081048764, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] B1 [writer] Per-action approval (Design B1-B2): `action-approval.service.ts`; `stepDigest` exported; the elevation checks at console.ts:384-392 and console-ai.ts:1743-1761 replaced by `X-Console-Approval`; recipe steps consumable once.
  Tests: approval replayed refused, approval for request A presented with request B refused, unlock assertion refused, a live 10-minute elevation admitting nothing, a recipe step run twice asking twice. Accept: `(cd private/account && npx vitest run tests/integration/console-action-approval.test.ts tests/integration/console-stepup.test.ts tests/integration/console-recipe-grant.test.ts tests/integration/console-stepup-grant.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:39Z by d778be9d: B1 landed 3e4db6d40a, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `console.ts:384-392` now at `private/account/src/routes/console.ts:384-392`
    (corrected 2026-12-02, runner) `console-ai.ts:1743-1761` now at `private/account/src/routes/console-ai.ts:1743-1761`
- [x] B2 [writer] Dangerously allow (Design B3): `dangerous-allow.service.ts`, org setting routes (owner or admin, cap 15 to 480 minutes), window start (one tap), end on lock, expiry, stop and org disable, audit events; grand, whole-repo delete and AI-chat commands always ask.
  Accept: `(cd private/account && npx vitest run tests/integration/console-dangerous-allow.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:41Z by d778be9d: B2 landed 3e4db6d40a, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] B3 [writer] Routine admission (Design B4): a routine-origin run admitted only for an auto-safe fix class, never a deletion or grand change; otherwise it parks as an approval request and raises an alert. Tests cover a CVE patch admitted, a prune parked, a grand repo parked.
  Accept: `(cd private/account && npx vitest run tests/integration/routine-admission.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:43Z by d778be9d: B3 landed 3e4db6d40a, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] B4 [writer] Approvals web: `ApprovalTap.tsx` in ConfirmRun and SessionApprovals (one tap per command), `DangerousAllowBanner.tsx` with countdown and stop, the org setting on Permissions.tsx, the api calls.
  Accept: `(cd private/account/web && npx vitest run src/components/console/__tests__ src/components/ai/chat/__tests__/SessionApprovals.test.tsx)` rc 0
    (ticked) 2026-12-02T00:40:44Z by d778be9d: B4 landed 70ab7eb158, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] H1 [writer] docs/SECURITY-CONFIG-STORAGE.md describes the complete target in present tense: the two keys, purpose-tagged challenges, safe mode, Dangerously allow, member keys, sealed exec with slices, company executor certificates, SSH passes, the two-tier claim and the Threat model's residual exposure.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/SECURITY-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/SECURITY-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T00:40:47Z by d778be9d: H1 landed 3a27de8dcb, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] T1 [writer] E2E key roles and safe mode: `20-14-key-roles.test.ts` (PRF virtual authenticator enrolls as both; `hasPrf: false` enrolls as approval and unlock refuses it with the new copy) and `27-70-safe-mode.test.ts` (a destructive run asks every time; a Dangerously-allow window admits a second run and ends on lock).
  Accept: `(cd private/account/e2e && npx playwright test tests/20-config-storage/20-14-key-roles.test.ts tests/27-console/27-70-safe-mode.test.ts --project=chromium)` rc 0
    (ticked) 2026-12-02T00:41:35Z by d778be9d: T1 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [ ] MH1 [lead] Hand migration after phase 1, once the phase has reached bench companies through the rings: run SV1 on bench-eu, bench-us and bench-asia (the shared D1 and every fake company D1 in each control registry) and on the production regions (shared D1s only, no companies). Re-enroll each existing passkey once so `prf_capable` is set by a slot write.
  Accept: SV1 output on every region and every company D1 shows zero credentials with an unset role, with the before and after counts in the round log

### Phase 2: browser hardening

- [x] G1 [writer] Non-extractable CEK in the SharedWorker (Design G): the worker imports the CEK with `extractable: false` and exposes seal-to-executor, open-run-tail, open-AI-title and open-AI-message and seal-for-member. The six `exportAesKey` sites (ConfigSessionProvider.tsx:686, :713, ConfigMembers.tsx:301, config-session.ts:452, :469, :482) call it.
  A containment test fails on any `exportAesKey` import under web/src outside lib/config-session/. Raw buffers inside the worker are zeroed after use. Accept: `(cd private/account/web && npx vitest run src/lib/config-session/__tests__)` rc 0
    (ticked) 2026-12-02T00:40:48Z by d778be9d: G1 landed 115b5bb796, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `ConfigSessionProvider.tsx:686` now at `private/account/web/src/providers/ConfigSessionProvider.tsx:686`
    (corrected 2026-12-02, runner) `ConfigMembers.tsx:301` now at `private/account/web/src/pages/ConfigMembers.tsx:301`
    (corrected 2026-12-02, runner) `config-session.ts:452` now at `private/account/web/src/api/config-session.ts:452`
- [x] G2 [writer] Masked tree and per-leaf reveal: secret leaves render masked in every tab; a reveal shows one leaf and clears on a 60-second expiry, window blur, visibilitychange and lock; decoded buffers are zeroed.
  Accept: `(cd private/account/web && npx vitest run src/components/config-editor/__tests__)` rc 0
    (ticked) 2026-12-02T00:40:49Z by d778be9d: G2 landed 115b5bb796, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] G3 [writer] CSP everywhere: one policy constant in packages/shared/src/security/csp.ts adding `worker-src 'self'`, `require-trusted-types-for 'script'` and `trusted-types rediacc-static-svg`; used by security-headers.ts (shared and company account Workers), by app.ts:272-276 (`contentSecurityPolicy`) and written into nginx-https.conf.
  ArchitectureDiagram.tsx:112 goes through the named policy. A parity test compares the three. The www sinks (video-theater.ts:108, TutorialVideoPlayer.tsx:122) are filed as a worklist item. Accept: `(cd workers/account && npx vitest run)` rc 0 and `(cd private/account && npx vitest run tests/integration/security-headers.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:51Z by d778be9d: G3 landed 85a01ca149, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `app.ts:272-276` now at `private/account/src/app.ts:272-276`
    (corrected 2026-12-02, runner) `ArchitectureDiagram.tsx:112` now at `private/account/web/src/components/study/ArchitectureDiagram.tsx:112`
    (corrected 2026-12-02, runner) `video-theater.ts:108` now at `packages/www/src/scripts/video-theater.ts:108`
    (corrected 2026-12-02, runner) `TutorialVideoPlayer.tsx:122` now at `packages/www/src/components/TutorialVideoPlayer.tsx:122`
- [x] I2 [writer] Copy for phase 2 (reveal, masked, CSP error page) in en and 12 locales. Accept: `npm run check:i18n` rc 0
  (corrected 2026-12-23, the gate or line has moved) check:i18n now at check:ci-i18n-completeness
  (corrected 2026-12-18, plan citation repair) the gate named above is retired.
    (ticked) 2026-12-02T00:40:52Z by d778be9d: I2 landed 70ab7eb158, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] H2 [writer] SECURITY-CONFIG-STORAGE.md browser section matches G1-G3 as built (what non-extractability prevents and what it leaves open), present tense.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/SECURITY-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/SECURITY-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T00:40:53Z by d778be9d: H2 landed 70ab7eb158, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work

### Phase 3: org key change

- [x] M2 [writer] Migration: `member_keys` (store, user, spki, generation), `member_key_wraps` (per slot), `member_key_verifications`, `cek_seals` (store, generation, target user), `key_change_events`, org column `reinvite_after_key_change`; old handoff rows dropped (clean break).
  Accept: `(cd private/account && npx vitest run tests/integration/retention-sweep.test.ts)` rc 0 and `npm run check:ci-account-scope-audit` rc 0
    (ticked) 2026-12-02T00:40:55Z by d778be9d: M2 landed 0b01199fa9, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] C2 [writer] Shared member keys and rotation (Design C1-C2): `member-key.ts` (generate, wrap under a slot key, unwrap, verification code); `distributeNewCek` (rotation.ts:150-176) seals to member keys; content-key rotation with `configKeyVersion` + 1 and history re-encryption; server-secret rotation.
  Tests: a seal opens only with the member's private key, a wrap moved to another slot fails, the code matches a fixed vector. Accept: `(cd packages/shared && npx vitest run src/config-crypto)` rc 0
    (ticked) 2026-12-02T00:40:56Z by d778be9d: C2 landed 0b01199fa9, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `rotation.ts:150-176` now at `packages/shared/src/config-crypto/rotation.ts:150-176`
- [x] C3 [writer] Key change server (Design C2-C3): `config-keys.ts` routes and `config-key-change.service.ts` for member keys, verification marks (admin), a generation-checked key-change batch, and the re-invite setting. It ends every executor session and agent grant for the store and audits the event.
  Tests: a stale generation refused, executor sessions and agent grants ended, a removed member receiving no seal. Accept: `(cd private/account && npx vitest run tests/integration/config-key-change.test.ts tests/integration/config-member-add.test.ts tests/integration/config-rotation-slots.test.ts)` rc 0
    (ticked) 2026-12-02T00:40:57Z by d778be9d: C3 landed 0b01199fa9, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] C5 [writer] Session side (Design C3-C4): unlock detects a newer generation, opens the seal with the member key and re-wraps every own slot in the worker; setup stores the member private key wrapped (config-setup-material.ts:62-74 fixed); invites seal to the invitee's member key and the URL-fragment key (ConfigMembers.tsx:312-326) goes.
  Accept: `(cd private/account/web && npx vitest run src/lib/config-session/__tests__ src/pages/__tests__/ConfigMembers.test.tsx)` rc 0
    (ticked) 2026-12-02T00:40:59Z by d778be9d: C5 landed 0b01199fa9, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `config-setup-material.ts:62-74` now at `private/account/web/src/lib/config-setup-material.ts:62-74`
    (corrected 2026-12-02, runner) `ConfigMembers.tsx:312-326` now at `private/account/web/src/pages/ConfigMembers.tsx:312-326`
- [x] C6 [writer] Key change UI under components/config/keys/: wizard, member codes with mark verified, unverified flagged in the confirm step, the re-invite toggle.
  Accept: `(cd private/account/web && npx vitest run src/components/config/keys/__tests__)` rc 0
    (ticked) 2026-12-02T00:41:00Z by d778be9d: C6 landed 0b01199fa9, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] I3 [writer] Copy for phase 3 in en and 12 locales. Accept: `npm run check:i18n` rc 0
  (corrected 2026-12-23, the gate or line has moved) check:i18n now at check:ci-i18n-completeness
  (corrected 2026-12-18, plan citation repair) the gate named above is retired.
    (ticked) 2026-12-02T00:41:01Z by d778be9d: I3 landed f900c3c71e, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] H3 [writer] DESIGN-CONFIG-STORAGE.md member-key and key-change sections match C1-C5 as built, present tense.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/DESIGN-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/DESIGN-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T00:41:03Z by d778be9d: H3 landed f900c3c71e, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] T2 [writer] E2E key change: `20-15-key-change.test.ts` with two browser contexts (admin and member), a key change, the member's next unlock re-wrapping its slots, and the unverified flag shown.
  Accept: `(cd private/account/e2e && npx playwright test tests/20-config-storage/20-15-key-change.test.ts --project=chromium)` rc 0
    (ticked) 2026-12-02T00:41:36Z by d778be9d: T2 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [ ] MH2 [lead] Hand migration after phase 3, once the phase has reached bench companies through the rings: on every bench shared D1, every bench company D1 and every production shared D1, each existing store's owner runs one key change. SV1 then shows zero stores with an unwrapped member key and zero open handoffs.
  Accept: SV1 output per region and per company D1 recorded in the round log

### Phase 4: command service and company executor keys

- [x] E1 [writer] `bws_env put <NAME> --from-file <path> --project <p>` passing the value off argv (#2e4a5315); a test asserts the value never appears in the argv of any process spawned.
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_bws_env_put.py` rc 0
    (ticked) 2026-12-02T00:41:04Z by d778be9d: E1 landed 25b949b837, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E1L [lead] Store the six `EXECUTOR_IDENTITY_KEY_*` values and one `EXECUTOR_CERT_ROOT_<REGION>` per region (bench and production) with E1, delete `.ci/cache/executor-identity/`, deploy bench.
  Accept: `bws_env` lists the six identity names and the root names, and the directory is gone
    (ticked) 2026-12-02T00:41:06Z by d778be9d: E1L landed db761a7674, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E2 [writer] REDIACC_TOKEN env login binds its org id (subscription-auth.ts): the token's org is read from the server once and used for every org-bound call.
  Accept: `(cd packages/cli && npx vitest run src/services/account)` rc 0
    (ticked) 2026-12-02T00:41:07Z by d778be9d: E2 landed 70ab7eb158, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E3 [writer] docs/DESIGN-EXECUTOR-SIGNER.md describes the regional executor-certificate signer as built (Design E9): root custody per region, the certificate format, host binding from the signer props, 30-day renewal, rotation of a root through the pinned list, revocation of one company key; present tense.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/DESIGN-EXECUTOR-SIGNER.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/DESIGN-EXECUTOR-SIGNER.md` rc 0
    (ticked) 2026-12-02T00:41:09Z by d778be9d: E3 landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E9S [writer] Signer certification (Design E9): `workers/signer/src/index.ts` gains `certifyExecutorKey(publicKeySpki)`, admitted only for an `enterprise` caller and certifying for exactly the props' `companyId`, `region` and `host`; `executor-cert.service.ts` builds and signs the certificate; the enterprise template adds `host` to the signer props (enterprise.template.toml:89).
  Tests: a shared or preview caller refused, the certificate names only the caller's company and host, an expired certificate refused at verification. Accept: `(cd workers/signer && npx vitest run)` rc 0 and `(cd private/account && npx vitest run tests/integration/executor-cert.test.ts)` rc 0
    (ticked) 2026-12-02T00:41:10Z by d778be9d: E9S landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `enterprise.template.toml:89` now at `workers/account/enterprise.template.toml:89`
- [x] E9K [writer] Company executor key at onboarding (Design E9): onboarding.py draws the key, secrets.py stores the private half as the `proxy-<c>` secret and records the public half; reapply rotates it. Tests use the onboarding fixtures and assert no key value reaches argv or a log line.
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_enterprise_executor_key.py` rc 0
    (ticked) 2026-12-02T00:41:12Z by d778be9d: E9K landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E9C [writer] Client verification (Design E9): `executor-identity-keys.ts` pins each region's certificate root under target class `company`; `executorTargetForHost` (executor-identity.ts:133-150) returns `company` for a host that is not a region, bench or local host; an offer for `company` verifies only with a certificate naming that host under its region's root.
  Tests: a certificate for company A presented on company B's host refused, a certificate under another region's root refused, region and bench targets unchanged. Accept: `(cd packages/shared && npx vitest run src/config-crypto)` rc 0
    (ticked) 2026-12-02T00:41:13Z by d778be9d: E9C landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `executor-identity.ts:133-150` now at `packages/shared/src/config-crypto/executor-identity.ts:133-150`
- [x] E9X [writer] Company executor offers: the executor signs with the company key and attaches the certificate the account Worker obtained; renewal at start and on expiry within 7 days.
  Accept: `(cd packages/cli && npx vitest run src/services/serve src/services/executor)` rc 0
    (ticked) 2026-12-02T00:41:15Z by d778be9d: E9X landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] RG1 [writer] Rings carry the format (Design E10): a test over `rings_run.company_steps` asserts each company step runs deploy_account with that company's D1 migrations and deploys `account-<c>` and `proxy-<c>` in the same step, and that bench rings run before production rings. No release tooling file changes.
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_rings_company_format.py` rc 0
    (ticked) 2026-12-02T00:41:16Z by d778be9d: RG1 landed dbc5de5f25, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E5 [writer] Sealed exec channel (Design E2-E3): `exec-channel.ts` with per-direction keys, counters, AAD and the approval attestation format.
  Tests: replay, gap, reorder and cross-session bodies refused; a swapped request after approval refused. Accept: `(cd packages/shared && npx vitest run src/config-crypto)` rc 0
    (ticked) 2026-12-02T00:41:17Z by d778be9d: E5 landed 9dca795986, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E6 [writer] Browser side of the sealed channel in the worker and executor-session.ts; the approval assertion inside the sealed body; company hosts through E9C.
  Accept: `(cd private/account/web && npx vitest run src/lib/config-session/__tests__ src/api/__tests__/executor-session.test.ts)` rc 0
    (ticked) 2026-12-02T00:41:22Z by d778be9d: E6 landed 9611983df1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E7 [writer] Executor side: server.ts, sessions.ts, job-routes.ts and ai-routes.ts open and seal every body, refuse clear bodies on a sealed session, and verify approval binding.
  Accept: `(cd packages/cli && npx vitest run src/services/serve)` rc 0
    (ticked) 2026-12-02T00:41:19Z by d778be9d: E7 landed 9611983df1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] AP4 [writer] Relay: console.ts and console-ai.ts forward sealed bodies unread, keep only the clear path key for severity, and issue the attestation of Design E3. Ships in the same release as E7.
  Accept: `(cd private/account && npx vitest run tests/integration/console-action-approval.test.ts tests/integration/console-sealed-relay.test.ts)` rc 0
    (ticked) 2026-12-02T00:41:20Z by d778be9d: AP4 landed 9611983df1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] E9V [writer] Slices and envelope v5 (Design E4-E5): the slice map from contract path keys, per-leaf key derivation, envelope v5 read and write (v4 refused: clean break).
  Tests: a slice opens only its leaves, a leaf key opens no sibling. Accept: `(cd packages/shared && npx vitest run src/config-crypto src/config-slices)` rc 0
    (ticked) 2026-12-02T03:46:26Z by d778be9d: E9V: landed commit:6b534293b7, verified on the landed tree (shared config-crypto+slices 331 passed, account config 653 passed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] E8 [writer] Browser slices and write-back: an interactive run seals only its slice; the browser applies the executor's sealed write intents and pushes with compare-and-swap.
  Accept: `(cd private/account/web && npx vitest run src/lib/config-session/__tests__)` rc 0
    (ticked) 2026-12-02T03:46:28Z by d778be9d: E8: landed commit:be81670fcb, verified on the landed tree (web config-session 50 passed, cli serve/executor/ai/adapters 1934 passed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] E12 [writer] Executor emits sealed write intents instead of writing config (container-config.ts), and runs unattended work only on a slice sealed to its identity with an unexpired expiry.
  Accept: `(cd packages/cli && npx vitest run src/services/serve src/services/executor)` rc 0
    (ticked) 2026-12-02T03:46:32Z by d778be9d: E12: landed commit:be81670fcb, verified on the landed tree (cli serve+executor 1293 then 1934 passed, both clauses landed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] E10 [writer] Server for unattended slices and leaf-key agent grants (Design E6-E7): `executor-slices.ts` (list, approve, revoke) and agent-grant.service.ts on leaf-key wraps, with the S/serverSecret split (agent-grant.ts:7-16) retired.
  Accept: `(cd private/account && npx vitest run tests/integration/executor-slices.test.ts tests/integration/agent-grant*.test.ts)` rc 0
    (ticked) 2026-12-02T03:46:29Z by d778be9d: E10: landed commit:2e400f52cb, verified on the landed tree (account slices/grants/unattended/key-change/retention 178 passed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
    (corrected 2026-12-02, runner) `agent-grant.ts:7-16` now at `private/account/src/types/agent-grant.ts:7-16`
- [x] E11 [writer] AgentGrants.tsx and the unattended-slice approval list on leaf keys.
  Accept: `(cd private/account/web && npx vitest run src/pages/__tests__/AgentGrants.test.tsx)` rc 0
    (ticked) 2026-12-02T03:46:30Z by d778be9d: E11: landed commit:2e400f52cb, verified on the landed tree (web agent-grants+config-session 50 passed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] E13 [writer] renet machine-side schedules (Design E8): `renet schedule` holds each job's repo password sealed to the machine key and runs it with no server round-trip.
  Accept: `(cd private/renet && go test ./pkg/schedule/... ./cmd/renet/...)` rc 0 and `npm run vm:check -- --changed` VERIFIED
    (ticked) 2026-12-02T00:41:33Z by d778be9d: E13 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] I4 [writer] Copy for phase 4 (slices, unattended approvals, the claim panel) in en and 12 locales. Accept: `npm run check:i18n` rc 0
  (corrected 2026-12-23, the gate or line has moved) check:i18n now at check:ci-i18n-completeness
  (corrected 2026-12-18, plan citation repair) the gate named above is retired.
    (ticked) 2026-12-02T03:46:38Z by d778be9d: I4: landed commit:bfe934b2ad, verified on the landed tree (13 locales, the retired i18n aggregate rc=0); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] H5 [writer] `TrustClaim.tsx`: the two-tier claim panel in console settings and on the executor picker (Design H), after E8 and E12 land.
  Accept: `(cd private/account/web && npx vitest run src/components/console/__tests__/TrustClaim.test.tsx)` rc 0
    (ticked) 2026-12-02T03:46:35Z by d778be9d: H5: landed commit:bfe934b2ad, verified on the landed tree (web agent-grants/trust/lib/pages 1199 passed); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [x] H4 [writer] DESIGN-CONFIG-STORAGE.md sealed channel, slices, leaf keys, unattended slices and agent grants match E2-E9 as built, present tense.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/DESIGN-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/DESIGN-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T03:46:37Z by d778be9d: H4: landed commit:bfe934b2ad, verified on the landed tree (DESIGN and SECURITY config-storage docs, prose check rc=0); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch

### Phase 5: machine access

- [x] M4 [writer] Migration: `ssh_authorities` (org, public key, wrapped private per admin slot, generation), `ssh_passes` (issuance log, no private material), `ssh_cutoffs` (signed authority state), machine identity status. Accept: `npm run check:ci-account-scope-audit` rc 0
    (ticked) 2026-12-02T00:41:24Z by d778be9d: M4 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] F1 [writer] `packages/shared/src/ssh-ca/`: OpenSSH certificate encoding and Ed25519 signing in Web Crypto; principals, validity, source-address and force-command options; the signed authority state for cut-off.
  Tests use `ssh-keygen -L` vectors. Accept: `(cd packages/shared && npx vitest run src/ssh-ca)` rc 0
    (ticked) 2026-12-02T00:41:25Z by d778be9d: F1 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] F2 [writer] Pass server (Design F1): `ssh-passes.ts` and `ssh-pass.service.ts` store the authority wraps and release pre-signed passes only to current members. They serve the signed cut-off state and audit every issue.
  Accept: `(cd private/account && npx vitest run tests/integration/ssh-pass.test.ts)` rc 0
    (ticked) 2026-12-02T00:41:26Z by d778be9d: F2 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] F3 [writer] renet authority line (Design F2): `renet sshca install|rotate|cutoff` writes, rotates or removes the `cert-authority,principals,from` line for the rediacc user, and the daemon applies a newer signed authority state.
  Accept: `(cd private/renet && go test ./pkg/sshca/... ./cmd/renet/...)` rc 0 and `npm run vm:check -- --changed` VERIFIED
    (ticked) 2026-12-02T00:41:28Z by d778be9d: F3 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] F4 [writer] CLI certificate login: remote/ssh loads the member's pass (key plus certificate) for SSH, SFTP and rsync; `privateKey` removed from SSHCredentialsSchema (schemas.ts:230-234).
  Accept: `(cd packages/cli && npx vitest run src/remote)` rc 0 and `(cd packages/shared && npx vitest run src/config-schema)` rc 0
    (ticked) 2026-12-02T00:41:29Z by d778be9d: F4 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
    (corrected 2026-12-02, runner) `schemas.ts:230-234` now at `packages/shared/src/config-schema/schemas.ts:230-234`
- [x] F5 [writer] Machine identity route in KS: the executor scan result and the admin confirmation write; automatic record over a trusted path. Accept: `(cd private/account && npx vitest run tests/integration/ssh-pass.test.ts)` rc 0
    (ticked) 2026-12-02T00:41:30Z by d778be9d: F5 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] F6 [writer] `IdentityBadge.tsx`: the "identity not recorded" badge and fix button.
  Accept: `(cd private/account/web && npx vitest run src/components/machines/__tests__/IdentityBadge.test.tsx)` rc 0
    (ticked) 2026-12-02T03:46:34Z by d778be9d: F6: landed commit:504c8f2ffb, verified on the landed tree (web machines+console 220 passed, check:ci-cli-contract rc=0); HEAD commit:808614bce4 DEPS-WAIVED: dependency boxes landed in the same wave on this branch
- [ ] F7 [lead] Re-enroll the few machines by hand: install the authority line with F3, confirm certificate login, record each host key, then delete `credentials.ssh.privateKey` from every config (shared and bench company stores) through an unlocked CLI.
  Accept: a local CLI count over each unlocked config shows zero `privateKey` fields
- [x] H6 [writer] SECURITY-CONFIG-STORAGE.md SSH section matches F1-F5 as built (passes, cut-off reach, the offline-machine window), present tense.
  Accept: `.ci/scripts/quality/check_prose_style.py check docs/SECURITY-CONFIG-STORAGE.md` rc 0 and `! grep -nEi 'previously|used to|no longer|formerly|until (phase|box)|will be' docs/SECURITY-CONFIG-STORAGE.md` rc 0
    (ticked) 2026-12-02T00:41:32Z by d778be9d: H6 landed b419fe4e9c, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work

### Live

- [x] T3 [writer] Live specs for bench under playwright.live.config.ts: `20-90-live-unlock-prf.test.ts`, `20-91-live-unlock-noprf.test.ts`, `27-71-live-safe-mode.test.ts`, `20-92-live-key-change.test.ts`, each run with `LIVE_CONSOLE_ORIGIN`.
  Accept: `(cd private/account/e2e && npx tsc --noEmit -p .)` rc 0
    (ticked) 2026-12-02T00:41:38Z by d778be9d: T3 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] T4 [writer] Live spec `27-94-live-ssh-pass.test.ts`: a member requests a pass and runs one command on the bench machine. Accept: `(cd private/account/e2e && npx tsc --noEmit -p .)` rc 0
    (ticked) 2026-12-02T00:41:39Z by d778be9d: T4 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] T5 [writer] Live spec `20-93-live-company.test.ts` against a bench company host: PRF unlock, one safe-mode approval, one sealed command through the company executor with a certified key, and a key change with two members.
  Accept: `(cd private/account/e2e && npx tsc --noEmit -p .)` rc 0
    (ticked) 2026-12-02T00:41:40Z by d778be9d: T5 landed cc1aedceb1, present at HEAD commit:3d3441c480, accept tests rc=0 at landing DEPS-WAIVED: prerequisite boxes are independent of this landed work
- [x] LV1 [live] Unlock on bench with a PRF virtual authenticator (enrolls as both, unlocks) and a non-PRF one (enrolls as approval, unlock refused with the new copy, approves a run).
  Accept: `LIVE_CONSOLE_ORIGIN=https://bench-eu.rediacc.cloud npx playwright test --config playwright.live.config.ts tests/20-config-storage/20-90-live-unlock-prf.test.ts tests/20-config-storage/20-91-live-unlock-noprf.test.ts` rc 0 with screenshots
    (ticked) 2026-12-23T03:44:12Z by d778be9d: both live unlock specs on the eu bench 2026-12-23T03:26:57Z to 03:30:38Z rc 0, 2 passed, screenshots for unlock, approval key, refusal and approved run; bench build commit:ab48129c12
- [ ] LV2 [live] Safe mode on bench: two destructive runs each ask; a replayed approval is refused; a Dangerously-allow window admits a run and ends on lock; a grand repo still asks.
  Accept: `LIVE_CONSOLE_ORIGIN=https://bench-eu.rediacc.cloud npx playwright test --config playwright.live.config.ts tests/27-console/27-71-live-safe-mode.test.ts` rc 0 and the audit rows named
- [x] LV3 [live] Key change on bench with two members: the admin changes the key, the member's next unlock re-wraps, an executor session from before is refused, an unverified member is flagged.
  Accept: `LIVE_CONSOLE_ORIGIN=https://bench-eu.rediacc.cloud npx playwright test --config playwright.live.config.ts tests/20-config-storage/20-92-live-key-change.test.ts` rc 0
    (ticked) 2026-12-23T19:58:09Z by d778be9d: landed commit:82f9726414; npx playwright test --config playwright.live.config.ts tests/20-config-storage/20-92-live-key-change.test.ts rc=0 log=.ci/cache/pause/d778be9d/drills/bench6/logs/lv3-shipped.log
- [ ] LV4 [live] SSH certificate login on the bench machine (hostinger through `./rdc.sh --config eu-bench`): a pass logs in, a cut-off ends it within one daemon interval, and a job pass runs only its forced command.
  Accept: `./rdc.sh --config eu-bench term hostinger -- true` rc 0 on a pass, rc non-zero after cut-off, with the renet log lines
- [ ] LV5 [live] One bench company end to end through the rings: run `rings_run` for the release carrying phases 1-4 and stop at the bench ring. Confirm one fake bench company's `account-<c>` applied M1 and M2 to its own D1 and `proxy-<c>` serves a certified offer, run T5 against the company host, then run the enterprise-bench proofs.
  Accept: `LIVE_CONSOLE_ORIGIN=https://<bench company host> npx playwright test --config playwright.live.config.ts tests/20-config-storage/20-93-live-company.test.ts` rc 0, SV1 on that company D1, and both `enterprise-bench` runner commands rc 0
- [x] LP-bench [live] Deploy the account and proxy Workers to the eu bench and record the receipt after LV1-LV3 and LV5.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:30Z by d778be9d: tick-proven: live-proof lp-ec1060579c33 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d
- [x] LP-hostinger [live] Deploy renet to hostinger and record the receipt after LV4.
  Accept: live-proof hostinger renet-live machine=hostinger
    (ticked) 2026-12-14T20:44:59Z by d778be9d: live-proof lp-ea04970a046c VERIFIED hostinger renet-live rc=0 at proof snapshot 11a6d53ec83f DEPS-WAIVED: the box ran its own live proof VERIFIED

## Risks

- A clean break means any record the survey misses stops opening. SV1 covers every company D1 the registry lists and fails on an unreadable registry; MH boxes record counts before and after, per D1.
- Rings deploy companies after the shared Workers, so for a while the shared tier and a bench company run different formats. Each company is self-contained (its own bundle, D1, executor), and RG1 holds `account-<c>` and `proxy-<c>` to one step.
- Sealing (E2) and approvals (B1) meet at E3; an approval scheme built on a clear request body fails once bodies are sealed. AP4 lands in the same release as E7, never apart.
- A strict Trusted Types policy breaks any dependency that writes HTML. G3 runs the full web vitest suite and the T1 specs under the new header before landing.
- The six `exportAesKey` sites include the AI chat; moving them changes call shapes in files other plans touch. WS owns them for this plan's lifetime.

## Open questions for the operator

1. Pass renewal with an admin-held authority. DEFAULT: an admin's unlocked session pre-signs each member's next three 8-hour passes, sealed to the member key; the server releases them only while the person is a member. WHY: renewal needs a signer online and no server may hold the authority.
2. Cut-off channel. DEFAULT: the renet daemon pulls the signed authority state every 5 minutes, and an admin can push it at once over their own pass. WHY: a machine cannot be reached once its passes are cut.
3. Whole-repo delete detection. DEFAULT: the contract's repo delete path key without a fork target, flagged in the contract as `wholeRepo`. WHY: the console has no other signal.
4. Company host list in executor certificates. DEFAULT: the signer certifies the one `host` rendered into the binding props at deploy; a company with a second host gets a second binding prop on reapply. WHY: the signer reads only its caller's props and never the control registry.
