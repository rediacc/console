# Rediacc Config Storage Provider — Design Document

## Overview

Config storage syncs CLI configs (SSH keys, machine addresses, credentials) between the members of an organization through the account server. Configs are encrypted on the client. One organization key, the CEK, encrypts every team's configs, and the server stores only ciphertext and never decrypts it. [SECURITY-CONFIG-STORAGE.md](SECURITY-CONFIG-STORAGE.md) is the short security summary; this document carries the formats, routes and flows.

## Goals

1. **Server never decrypts.** The server holds no CEK, no unlock secret and no member private key.
2. **Passkeys first.** A passkey with PRF unlocks; any passkey approves a dangerous action; a recovery code is the fallback unlock.
3. **Team sharing.** Every member of the organization opens the same CEK; the server decides which team's configs each member may read.
4. **No lockout.** A recovery code and a second unlock key per member, and a server-enforced safety net.
5. **Key changes without re-invites.** A new CEK reaches every current member automatically.
6. **Cross-platform.** Windows, macOS and Linux, with the browser on any device.

## Security model

**The claim.** Stored configs are confidential against a compromise of the server's storage, the server's code and a passive or active operator, as long as the web app a person unlocks in is genuine. Every blob is bound to its store, config, team and version, so the server cannot swap one config's blob for another's or edit a blob undetected. The design does not protect against a server that serves a malicious web app to a person who then unlocks in it, or that withholds the newest version from a device that never saw it.

### What the server can and cannot learn or do

| Area | The server can | The server cannot |
|---|---|---|
| Content | Remove its own two layers (SDK and org passphrase) | Remove the CEK layer: it holds no CEK, unlock secret or private key |
| Metadata | Read the plaintext envelope: config id, team, version, SDK epoch, last-modified time, blob size, the number of leaves and of committed fields and each field's value kind, the path key of each console command it relays, plus request times and client IPs | Read config, machine, repository or storage names: config names are sealed and blinded per team, commitment keys are blinded, leaves are stored under blinded ids, and a fresh salt per push hides which values changed |
| Authorship | Record which member wrote each version (`updated_by_user_id`, and `author_user_id` on an archived version), and show that member's display name to every reader of the config | Link an author to any leaf, name or value: the column sits beside the version, not inside the blob |
| Command traffic | Relay sealed command requests, output, slices and write intents | Open them: they are sealed end to end between the browser and the command service ([Sealed channel](#sealed-channel)) |
| Substitution | Refuse, delay or drop any request | Serve one config's blob as another config's, another team's or another version's, or next to edited commitments: the GCM tag fails |
| Key distribution | Relay sealed keys | Substitute a member's public key unnoticed by an admin who compares verification codes; substitute a command service key (pinned in the clients) |
| Team boundary | With [team isolation](#team-isolation) off, decide alone who reads which team's configs, since every member holds the one CEK. With it on, refuse a member their own team's store | With team isolation on, open a team's config for someone outside the team: it holds only ciphertext and seals made to the team's members, the owner and the admins |
| Rollback | Serve an old version to a device that never saw a newer one | Serve the CLI a version older than its high-water mark |
| Availability | Delete blobs, rows and history | - |
| Web app | Serve modified JavaScript to a person who then unlocks in it | - |

The anti-downgrade and tombstone rules are enforced by the server against writers: a member or agent that does not know a value cannot delete or silently drop it.

## Key hierarchy

```
Unlock key (passkey PRF output, recovery code, or a device secret)
  │
  ├─ HKDF(unlock_secret ‖ server_secret) → slot wrapping key
  │    └─ unwraps → CEK
  │         ├─ unwraps → per-config content key
  │         │    ├─ derives → leaf keys, one per leaf → config blob (CEK layer)
  │         │    └─ derives → agent grant intent keys (pseudo-leaf `#agent-intents/<grantId>`)
  │         ├─ derives → policy keys (one per config entry)
  │         └─ unwraps → machine authority (SSH CA private key, admins only)
  │
  └─ HKDF(unlock_secret) → member key wrapping key
       └─ unwraps → member private key (X25519)
            └─ opens → CEK seal (a new CEK, after a key change or an invite)

Machine secret
  └─ HKDF(secret ‖ server_secret) → wrap of the CEK

Agent grant secret S
  └─ HKDF-SHA256(S, salt grantId, info rediacc-agent-grant-wrap-v1) = K → HKDF(K, …) → slot key → wrap of the grant's slice (leaf keys, policy keys, intent key)

Executor encryption key (X25519) or machine key
  └─ opens → unattended slice (leaf keys and policy keys of the approved scope)

Server (never leaves the server)
  ├─ sdkMaster → HKDF(sdkMaster, epoch) → SDK layer key (5-minute windows)
  └─ org passphrase, sealed under ACCOUNT_CONFIG_SERVER_KEY → org-passphrase layer
```

### What lives where

| Secret | Location | Protection |
|---|---|---|
| Passkey private key | Passkey provider | Biometric or PIN |
| Unlock secret (PRF output) | Derived during the ceremony, RAM only | Never stored, never sent to the server |
| Device secret (CLI) | OS-native secure storage, indexed by `storageKeyId` | Kernel keyring, Keychain or DPAPI |
| Recovery code | The member's recovery kit | Printed or saved by the member |
| Slot wrap of the CEK | Server DB, one per unlock key | Opens only with that unlock secret and the store's `server_secret` |
| Member private key | Wrapped once per unlock key, server DB (`member_key_wraps`) | Opens with one unlock secret alone, so a replaced `server_secret` does not lock a member out |
| Member public key | Server DB, plaintext (`member_keys`) | Public; its verification code lets an admin confirm it |
| CEK seal | Server DB (`cek_seals`), one per member awaiting a new CEK | Opens only with that member's private key; deleted once the member's slots hold the new CEK |
| Per-config content key | Inside the config envelope, wrapped under the CEK | CEK |
| Leaf keys | Derived from the content key; travel only inside a slice (a run slice in a sealed request, an agent grant's wrap, an unattended slice sealed to its recipient) | The slice's own seal |
| Agent grant slice | Server DB (`config_agent_grants.wrapped_slice`) | Opens only with the grant's secret `S`, which the server never holds |
| Unattended slice | Server DB (`executor_slices.sealed`) | Opens only with the recipient's X25519 private key |
| Agent grant config change | Server DB (`agent_grant_intents.sealed`), until its person decides | Opens only with the grant's intent key |
| `server_secret` | Server DB | Served only to current members; replaced on a key change |
| `sdkMaster` | Server DB | Never transmitted |
| Org passphrase | Server DB, sealed under `ACCOUNT_CONFIG_SERVER_KEY` | The Worker secret is not in the database |
| Config blobs | Object storage (R2 or RustFS) | Three layers; the CEK layer is out of the server's reach |
| Config token | CLI token file (0o600) | Hashed on the server, rotating, IP-bound |

## Members and passkeys

### Unlock keys and approval keys

A member holds two kinds of passkey. One passkey fills both roles unless the member or the organization requires a separate approval key.

| Role | Passkey | Produces | Used for |
|---|---|---|---|
| Unlock key | One that supports PRF: a FIDO2 key such as a YubiKey, a phone over QR (WebAuthn hybrid), iCloud Keychain, Google Password Manager, 1Password | A PRF output from the salt `rediacc-prf-eval-v2` | Unwrapping the CEK and the member private key |
| Approval key | Any passkey, Bitwarden included | A WebAuthn signature | Approving one dangerous command, or turning on Dangerously allow |

Each unlock key is a slot: a wrap of the CEK under `HKDF(unlock_secret ‖ server_secret)`, beside a wrap of the member private key under `HKDF(unlock_secret)`. A new slot is added from an unlocked session, and a slot is removed without touching the CEK. The store's `requirePasskey` setting refuses unlock methods other than passkeys and recovery codes.

An approval key is registered by its credential id and public key. The approval public keys of every member are part of the sealed member record, so the command service verifies an approval without trusting the account server's answer.

The organization setting `requireSeparateApprovalKey`, and the same setting per member, refuses an approval signed by a passkey that is also one of that member's unlock keys.

### Recovery kit and safety net

Every enrollment generates a recovery code (`RC1-`, 160 random bits) in the client, shown in a recovery kit that must be saved before enrollment continues (a save check on the last 4 characters, or a QR scan). The recovery code is an unlock slot like any other. A recovery-code unlock alerts every member of the store and asks the member to keep or replace the code.

Each member is asked to add a second unlock key, so losing one device never locks them out. The server refuses a slot deletion, member removal or member leave that would leave the store with fewer than two key holders and no recovery slot (`CONFIG_SAFETY_NET`). A key holder is a distinct user with an unlock slot at the current key generation; machine secrets and agent grants do not count.

### Machine secrets

A headless machine enrolls with a machine secret (`RM1-`, 160 random bits) minted in the portal while the store is unlocked. The browser wraps the CEK under `HKDF(HKDF(machine_secret, info 'rediacc-machine-secret-v1') ‖ server_secret)`. A machine secret acts as the member who minted it, is scoped to the organization, a team or one config, and is revoked in the portal.

### Member keys

Each member holds one X25519 key pair per store. The public half is stored in the clear in `member_keys`. The private half is wrapped under each of the member's unlock slots (`member_key_wraps`) with `HKDF(unlock_secret, info 'rediacc-member-key-wrap-v1')`, so any one slot opens it and a replaced `server_secret` does not matter. Store setup registers the owner's key pair and wraps from the slot secrets the setup wizard just built.

A member replaces their own key from an elevated session (`POST /configs/keys/me/replace`). The replacement must re-wrap the private key under every slot method the member holds. It then bumps the key's generation and drops the old wraps and every seal made to the old key, in one batch.

Two codes are compared before a vault key changes hands (`packages/shared/src/config-crypto/compared-key.ts`). Both are 80 bits of PBKDF2-SHA-256 with 600,000 rounds, shown as `XXXX-XXXX-XXXX-XXXX` in the pairing alphabet. The **member code** covers a member's public key, the user id and the store id. The member's own browser makes it from their private key, on the invite page and on the Key slots page, and the person who shares the key types it. The **vault code** covers the vault key, the store id and the key's generation, so everybody who holds the vault sees the same one. A member types it before a sealed key is used: at the invite and at the first unlock after a key change. The server sends neither code. A vault key is sealed only to a `ComparedMemberKey`, which comes from a typed code or from the caller's own private key.

### Adding a member

1. An admin invites the member. The invite link carries no key material.
2. The invitee opens the link, signs in and registers a passkey and a recovery slot. The browser creates the member key pair and wraps its private half under both slots. Only the public key and the wraps reach the server.
3. The invitee sees their verification code and waits. The admin, unlocked, compares it with the member over a call or in person, then shares the key: the admin's browser seals the CEK to the member's public key (`POST /configs/keys/seals`), bound to the store, the member, the CEK generation and the member-key generation.
4. The invitee opens the link again, unlocks with an unlock key, opens the seal and registers the slots that wrap the CEK (catch-up).

### Removing a member

The member's slots, member key and wraps, seals, pending invitations and config tokens are deleted, and their next request is refused. Their machine passes expire or are cut off ([Machine access](#machine-access)). What they already pulled stays on their devices; a key change keeps a CEK they kept from opening later configs.

## Key change

A key change (`rdc vault rotate-key`, or the portal's key change page) is a client operation, since the server never holds the CEK.

1. `POST /configs/key-change/begin` (owner or admin, elevated, 2FA) answers a snapshot: every config with its version, every version to re-encrypt, every member key with its verification state, the members who have no key, and the re-invite setting. The portal shows each member's code and flags every unverified member before the admin continues.
2. The admin's browser or CLI pulls every config with the old CEK and creates a new CEK and a new `server_secret`.
3. It re-keys every per-config content key (a `configKeyVersion` bump), every policy record and every archived version under the new CEK, and re-wraps the admin's own slots.
4. It seals the new CEK to the public key of every current member that has a member key. Removed members and members without a key receive nothing.
5. `POST /configs/key-change/complete` replays the snapshot. The server refuses the call when anything moved underneath, then writes every config, history row, policy record, seal and the new `server_secret` in one change, bumps `cekGeneration`, and ends every executor session, agent grant and machine secret of the store. Agents need new grants. The change is recorded in `key_change_events`, which stays for 365 days; `GET /configs/key-change/status` names the members still catching up.
6. At their next unlock, members open their member key with a slot they still hold, open the seal, and re-wrap their slots under the new CEK (`POST /configs/keys/catch-up`, catch-up unlock). No new invitation and no new recovery kit is needed, and the seal is deleted once no slot of the member is behind.

The server orders the change: it refuses a push underneath a key change in progress, and a write sealed under an old generation answers 409 `stale_cek_generation`. A catch-up written against a generation the store has since left answers 409 `stale_generation`. Each member's seal names its generation, so a device still holding the old key re-reads its seal instead of failing with a decryption error.

The organization setting **re-invite after a key change** (`PATCH /configs/keys/settings`) replaces step 4: the new CEK is sealed to the admin only, and every other member joins again through an invitation, with a verification code compared at each one.

## Approvals

The command contract marks each command's severity. A dangerous command is one that changes or deletes data on a machine or repository.

### Safe mode

Safe mode is the default for every member. Each dangerous command needs one approval:

```
challenge = SHA-256(canonical({
  v: 1, orgId, sessionId, commandPath, params, positionals, target,
  nonce, expiresAt
}))
approval  = WebAuthn assertion over challenge by an approval key
```

The browser shows the command in full before the tap. The command service verifies the signature against the member's registered approval keys, checks the digest against the command it is about to run, and records the nonce, so an approval runs exactly one command once. An approval expires after 5 minutes unused.

### Dangerously allow

The organization setting `allowDangerousMode` is off by default. With it on, a member turns on Dangerously allow for a chosen window between 15 minutes and 8 hours, with one approval whose challenge names the window. While it is on, dangerous commands run without a tap, a banner on every page names the end time, and it ends early when the config locks or the member turns it off.

### What always asks

- A change to a grand repository and a whole-repository deletion ask for an approval in every mode.
- Every command an AI proposes, in the AI console or through an agent, asks for its own approval in every mode. The AI never holds an approval key.
- The policy record still applies first: an approval never widens what the policy allows.

### Scheduled routines

A routine (a security or CVE check, a backup, a health check) runs unattended under a standing approval an admin signs once. The standing approval names the routine, the fix types it may apply (for example a patch-level image update or a restart of a failed service), and the machines and repositories it may touch. A finding outside those fix types waits in the console for a person to approve it.

## The command service

The command service (the executor) is the CLI running as `rdc serve`. The hosted placement (`--mode container`) runs per region behind the proxy Worker; the self-hosted placement (`--mode daemon`) runs on the organization's own host, enrolled with a machine secret.

### Proven identity

1. The service mints an ephemeral X25519 key pair per session and signs an offer `{v, ephemeralPub, sessionId, orgId, target, expiresAt}` with its Ed25519 identity key, one per deployed target (`eu`, `us`, `asia`, `bench-eu`, `bench-us`, `bench-asia`). The Worker secret `EXECUTOR_IDENTITY_KEY` holds it; the deploy uploads it from bws `EXECUTOR_IDENTITY_KEY_<TARGET>` (`rediacc_ci.deploy.deploy_proxy`), and the proxy hands it to the container as `REDIACC_EXECUTOR_IDENTITY_KEY` beside `REDIACC_EXECUTOR_TARGET`.
2. The public halves are pinned in the web bundle and the CLI (`packages/shared/src/config-crypto/executor-identity-keys.ts`, with key ids and the rotation steps). The client verifies the signature against that set and checks the session, its own org, the target its host stands for, and the expiry, before it seals anything. A refusal carries a stable code (`EXECUTOR_IDENTITY_BAD_SIGNATURE`, `_UNKNOWN_KEY`, `_WRONG_TARGET`, `_WRONG_ORG`, `_WRONG_SESSION`, `_EXPIRED`, `_UNKNOWN_TARGET`, `_MALFORMED`, `_ORG_UNKNOWN`).
3. The session key is derived from the offer's ephemeral key and a client ephemeral key, with the session, org and target in the HKDF info and the AES-GCM additional data. A blob bound to another session is refused (`EXECUTOR_GRANT_UNBOUND`).
4. A session ends after 30 minutes idle and after 8 hours at most; a session never used before its offer expires (5 minutes) is dropped.

The `dev` target signs with a key whose private half is public by design (`EXECUTOR_IDENTITY_DEV_PRIVATE_KEY`); a client accepts `dev` only from a local host (`localhost`, `*.localhost`, a loopback address). A host no pinned key serves is refused. The console header shows the fingerprint of the key the service proved itself with.

### Sealed channel

Every request and response body on a session is sealed end to end (`packages/shared/src/config-crypto/exec-channel.ts`), so the account Worker and the edge between the browser and the service carry only ciphertext.

- **Keys.** The browser's ECDH with the offer's ephemeral key yields a shared secret, and HKDF derives one AES-256-GCM key per direction. Neither side sends a channel key.
- **Counters.** Requests carry a counter `n` from 1 that rises by exactly one, and the service opens request `n` only after `n - 1`: a replay, a gap and a reorder refuse. Response frames carry their request's `n`, a sequence `q` from 0 and a final `fin` flag, so a frame moved between responses, a dropped frame and a cut-off stream refuse at the browser. Every frame's AAD is `(v, sessionId, orgId, target, direction, n, q, fin)`.
- **Approvals under sealing.** The browser names the digest `d = stepDigest(request)` and receives a challenge `c = SHA-256("rediacc-approve-v1" ‖ d ‖ nonce)`; `c` and the nonce go inside the sealed request, while the passkey assertion travels beside it in the clear `X-Console-Approval` header, the one field the server can read. The account server issued `c` itself (bound to the user and session for 2 minutes, from the digest it computed) and so holds it without opening the request: it verifies the assertion against `c`, consumes `c` and adds a signed attestation of `(c, user, org, session)` on the leg to the service. The service recomputes `d` and `c` from what it opened and verifies the attestation, so a request swapped after the tap fails there.
- **What stays clear.** The relay reads only the command's path key, which it needs for the severity decision and rate limits.
- **No CEK on the service.** The service never holds a CEK: the session grant carries no key, and each request brings only its slice and scoped keys, held for that request alone. No browser operation seals a CEK to an executor, and a grant that carried one is refused unopened.

### Slices

The browser keeps the CEK and the content keys. Each sealed command carries a run slice (`packages/shared/src/config-crypto/run-slice.ts`): the leaf keys of the leaves that command reads, the config version they were cut from, the policy keys of the config's records and an expiry 5 minutes out.

- **The slice map.** `packages/shared/src/config-slices/` maps each contract path key to the leaves its command reads: the target machine and its base leaves, the named repository, and nothing else. A name the request carries that the document lacks travels as `absent`, never as a key.
- **Opening.** The service pulls the blob with its own config token and opens exactly the slice's leaves ([Envelope v5](#envelope-v5-leaves-binding-and-deletion)). A leaf key opens its leaf and no sibling, and the slice never carries the manifest key or the content key.
- **An AI turn.** The assistant may run any command over any resource, so its request carries the document of the config it runs against, cut as a slice the same way, with one exception: of the AI providers it carries only the one the turn uses, from that config or from the org-level config beside a team config's. Each provider is a leaf of its own (`/aiProviders/<name>`; in the document it stands at `/ai/providers/<name>`), and `/ai/providers` stays as an empty record for builds that do not know the section. A config stored in the older form, one leaf for all providers, is saved once more, unchanged, before its first AI turn (`separateAiProviders`). Where that save is refused and the config has several providers, the browser refuses the turn, and it checks every slice once more before it leaves the tab. A config that holds both forms, written by an older build, is refused too, since the keys may differ. An approval, a form answer and a change of mode call no model and carry no provider.

### Write intents

A service holding a slice cannot push. A command that changes config (for example `repo create` adding a repository) returns its change as write intents (`packages/shared/src/config-slices/write-intents.ts`): `set` a leaf to a value or `delete` a leaf, bound to the store, config, team and base version.

- **Reach.** An intent may touch a leaf of the slice, or create a leaf the document did not hold when the slice was cut. Any other leaf refuses the whole set, so a compromised service cannot rewrite a machine or a credential the command never read.
- **Saving.** On an interactive run the intents return inside the sealed response. The browser checks them, applies them to its newest copy and pushes with compare-and-swap, replaying a version conflict on a fresh pull.
- **Agent grants.** An agent grant's calls have no browser on the line; their intents wait sealed for the grant's person ([Agent grants](#agent-grants)).

### Unattended slices

Work that runs while nobody watches (an unattended window, a routine, a machine key) runs only on a slice a person approved for it (`packages/shared/src/config-crypto/unattended-slice.ts`).

- **The payload.** Per config, the leaf keys of the approved machines and repositories and of the base leaves a machine command reads, the policy keys of the config's records, the version it was cut from, and an expiry of at most 30 days. Never the CEK or a content key.
- **The recipient.** The payload is sealed to an X25519 key: the service's encryption key, which the browser accepts only from a statement the service's pinned identity key signed (`executor-enc-key.ts`; a company service's statement carries its regional certificate), or a machine key's own public key. The seal binds the slice id, org, kind, recipient fingerprint and expiry, so a slice moved or relabelled does not open.
- **The server.** `executor_slices` holds the sealed payload, the approved names sealed again under a CEK-derived key for the settings list, and the clear facts it needs to list and expire it: kind, recipient fingerprint, expiry, counts and a scope digest. A change to the approved set is a new slice; there is no update. Revoking one, or a key change of the store, ends it at once, and the service refuses a slice past its expiry.
- **Machine-side schedules.** A scheduled job's repository password is sealed to the machine's renet key and held on the machine, so no server holds it between runs.

The executor never holds a CEK here either: an unattended run opens only the slice a person approved, and a key a person did not approve stays out of its reach.

The self-hosted service and the CLI derive the keys on the organization's own host, so no Rediacc system sees a secret.

### Known machines only

The service refuses SSH to a machine with no recorded host identity (`SSH_HOST_KEY_UNPINNED`). An admin records it once: the console scans the machine's host keys through the service, shows the fingerprints, and the admin confirms them, which writes them to the config (`rdc machine scan-keys <machine>` does the same from the CLI). A changed host key is refused until an admin confirms the new one.

## Machine access

People and the command service reach machines with machine passes: OpenSSH user certificates of about 8 hours. The machine authority's private key is sealed under the CEK and opened only in an admin's unlocked session, which signs passes for members on request. Each machine trusts the authority through `TrustedUserCAKeys` and keeps a revocation list.

- **Expiry.** A removed member loses machine access when their last pass expires.
- **Emergency cut-off.** An admin pushes a revocation (the member's pass serials, or the whole authority with a new one) to every machine at once.

## Team scoping

By default, team scoping is server-side access control, not cryptographic isolation. One CEK encrypts every team's configs and every member holds it, so the server refuses a member access to another team's configs on every request; the key does not. An owner can turn on [team isolation](#team-isolation), which gives each team a store and a CEK of its own; the rules below then still apply on every request, on top of the keys.

| Caller | Org-level config (`teamId` null) | Config of team T in the store's org | T archived | T in another org, or no such team |
|---|---|---|---|---|
| Org owner or admin | read, write, delete | read, write, delete | read only | 404 `team_not_found` |
| Team admin of T | read, write | read, write, delete | 403 | 404 |
| Member of T | read, write | read, write | 403 | 404 |
| Org member outside T | read, write | 403 `team_forbidden` | 403 | 404 |

- **Token scope.** A config token minted from a team-scoped credential carries `scope_team_id`, which narrows the table and never widens it; the one admission beyond a team's own configs is the org-level config.
- **Revocation.** Membership is never cached in a token, so removal from a team takes effect on the next request. The CLI then purges its offline copy of that config.
- **Refusals.** Config-token routes answer `403 { error, code: 'team_forbidden', newServerToken }`; session routes answer the same code without a token. Each refusal is logged as `config.auth.team_forbidden` and depends only on what the request sent.
- **Listing.** `GET /configs`, the executor grant's config list and the portal's `configCount` hold only the configs the caller may read.
- **Store-wide by design.** Key changes, member management and slots are owner and admin operations over the whole store.
- **Configs per team.** An org setting (`config_org_settings.configs_per_team`, `one` by default, `multiple`) decides how many configs a team, or the org level, may hold. An owner or admin changes it through `PATCH /configs/org-settings` after two-factor and elevation, and each change is audited as `config.settings.changed`. Under `one`, the first push of a second config for a team is one conditional insert that answers 409 `config_exists_for_team` with the existing `configId` and `lastModified`, so two concurrent first pushes cannot both land; updates of an existing config are never refused. Changing `multiple` to `one` answers 409 `configs_per_team_conflict` listing each team with more than one config. Orgs that already held several configs for one team start on `multiple`. The team's first config is its default; deleting the default promotes the oldest remaining one.

**What this does not stop.** With team isolation off, a member of team X holds the key that opens team Y's ciphertext, and decrypts it if it arrives another way (a storage dump, a leaked backup, an authorization bug).

### Team isolation

Team isolation (`config_org_settings.team_isolation`, `off` by default) gives each team its own config store: its own CEK, key slots, member keys, recovery slot and machine secrets. The org store keeps the org-level config and the machine authority. Only an owner turns it on or off, through a ceremony that runs in the owner's browser.

Which key opens what, by caller:

| Caller | Key of the org store | Key of team T's store, isolation off | Key of team T's store, isolation on |
|---|---|---|---|
| Org owner or admin | yes | the org key | yes, every team store |
| Member of T | yes, if enrolled in it | the org key | yes |
| Org member outside T | yes, if enrolled in it | the org key, stopped only by the access check | no |
| Account server | no | no | no |

The server resolves a team's config to that team's store; a team that has none resolves no store rather than the org store. A caller outside the team is refused with 403 `team_forbidden` before any store is looked up.

**Turning it on.** The state moves `off` → `migrating` → `on`.

1. **Begin.** The owner proves two-factor, holds an elevated session and signs a `team-isolation` passkey assertion bound to the org and the target state. Agent grants, unattended slices, executor sessions and machine secrets that reach a team config are revoked, one event each, and listed on the page to be issued again.
2. **Move, one team at a time.** The browser makes the team store with a fresh CEK, re-encrypts every retained version of the team's configs under it with a fresh content key, re-seals labels and policy records, and seals the CEK to the member key of each team member, owner and admin. Config ids and version numbers stay the same.
3. **Commit.** The server marks a team as moved only after every version reads back from the team store. A reload resumes at the first team not yet committed.
4. **Finish.** A second passkey assertion. The server reads every version back once more, deletes the org store's copies and their history, and sets `on`. One recovery kit is shown, whose code opens every new store.

While it runs, reads are served from the org store and a write to a team config is refused with 423 `isolation_migrating`. An abort deletes the team stores made so far and returns to `off`.

**Members.** A member's next unlock finds the seal, opens the team CEK with their member key, writes their own slot in the team store and holds the key from then on. A CLI that still points at the org store gets 409 `config_moved` with the new store: it re-points itself when the device holds a slot there, and otherwise prints the `rdc vault enable` line.

**The org store afterwards.** It takes no team config, not even one it never held: a push of one answers the same 409 `config_moved`, or 403 `team_store_missing` for a team without a store. A key change there covers the configs it still holds, and is refused with 409 while either ceremony runs.

**Turning it off.** The state moves `on` → `reverting` → `off`, with the same two assertions. Every retained version of each team is re-encrypted under the org CEK into the org store, the org CEK is sealed to team members who held no slot there, and the team store is deleted once every version reads back. An abort is possible until the first team is committed.

**Unlock all.** The PRF salt is one constant, so one passkey tap yields one slot secret for every store. The wrapping key still differs per store, because each store has its own `server_secret`. One unlock therefore opens every store the person belongs to, each in its own custodian scope, and the server names only the stores of teams the person is in.

**What isolation does not protect.**

- **Old keys.** Whoever held the org CEK before the ceremony keeps it. It still opens every copy of a team config made before the purge: an offline CLI cache, a storage dump, a bucket backup or a database bookmark, for as long as that copy is kept. Isolation protects what is written after the ceremony.
- **The org-level config.** It stays in the org store under the org CEK, and the access check still admits any org member. A secret one team must not see does not belong in it. A key change of the org store moves this config off the key that former members held.
- **Owners and admins.** They hold the key of every team store.
- **The portal code.** A hostile account server that serves modified JavaScript reads whatever the browser decrypts, with one store or with many.
- **New teams.** Team stores are made by the ceremony alone, and only for teams that hold a config at that time. A team without one gets a store only after isolation is turned off, the team has a config, and isolation is turned on again.


## Config names

A config's display name is sealed on the client, so the server holds ciphertext and never a name. Two keys derive from the CEK with HKDF-SHA256 and an empty salt, and a CEK change re-keys both:

```
labelKey = HKDF(CEK, info = 'rediacc-config-label-v1')
blindKey = HKDF(CEK, info = 'rediacc-config-name-blind-v1')
```

- **Sealed label.** AES-256-GCM under `labelKey` over the display form (case kept), stored as `config_entries.label_sealed`. The AAD is `'rediacc-config-label-aad-v1' NUL canonical({ storeId, configId, teamId | null })`, so a label moved to another config, team or store fails the GCM tag.
- **Blind.** `base64url(HMAC-SHA256(blindKey, (teamId or '') NUL normalise(name)))`, stored as `name_blind`. `normalise` is Unicode NFKC, case fold, trim and inner whitespace collapsed to one space, 1 to 64 characters, so `" Prod  EU"` and `"prod eu"` give one blind. The team is part of the input, so equal names in two teams give unequal blinds and the server learns no cross-team equality.
- **Uniqueness.** A partial unique index on `(config_store_id, coalesce(team_id, ''), name_blind)` where `name_blind IS NOT NULL` makes the server refuse a duplicate name within a team with `409 config_name_taken`, without reading either name.
- **Routes.** A push may carry `{ labelSealed, nameBlind }`, and `PUT /configs/:id/label` sets or renames. A label sealed under a generation other than the store's `cek_generation` answers 409 like a stale push. The `config.label.set` event records the config id, never the name.
- **Key change.** The commit carries a re-sealed label and a recomputed blind for every labelled entry and is refused when one is missing. A config with no label stays valid and shows its short id.
- **Server learns.** Per team, how many configs are labelled and when a label changed. It does not learn a name, its length beyond the GCM length, or any equality between teams.
- **CLI.** `rdc vault enable --name <name>` (default the local config's name) compares the blind of the name against the team's entries: a match attaches with no prompt, no match creates a labelled config, and a taken name exits naming the existing config id.

## Envelope v5: leaves, binding and deletion

A config blob is a set of leaves, each sealed under its own leaf key, derived from the config's content key, which the envelope carries wrapped under the CEK:

```
wrappedConfigKey = AES-GCM(CEK, contentKey,
  aad = 'rediacc-config-key-v1' NUL canonical({ storeId, configId, teamId | null,
                                                configKeyVersion, cekGeneration }))

leafKey = HKDF-SHA256(contentKey, salt = empty,
  info = 'rediacc-config-leaf-v1' NUL canonical({ storeId, configId, teamId | null,
                                                 configKeyVersion, pointer }))

leaf AAD = 'rediacc-config-leaf-aad-v5' NUL canonical({
  v: 5, storeId, configId, teamId | null, version, sdkEpoch, configKeyVersion,
  commitments: SHA-256(canonical({ alg, fckSalt, fields })), pointer,
})

blob = { v: 5, manifest, leaves: { <leaf id>: <sealed leaf> } }
```

A reader rebuilds the AAD from its own pointer (the CLI's `remote` block, the portal's store and config choice), never from the pull response.

- **Leaves.** A section whose value is a non-empty object is one leaf per child (`/machines/<name>`); any other section is one leaf. Each leaf is stored under a blinded id, HMAC-SHA256 over its pointer under a key derived from the content key, so the server sees how many leaves a config holds and never their names.
- **Manifest.** The sorted list of leaf pointers is a leaf too (pointer `#manifest`): a reader with the content key refuses a blob that drops, adds or swaps a leaf. A slice never carries the manifest key, and its holder checks that each of its own leaves is present.
- **Blinded names.** A commitment key is `base64(HMAC(PBK, pointer))` with `PBK = HKDF(contentKey, salt = configId, info = 'rediacc-config-ptr-v1')`. One pointer keeps one key across pushes, and the same name in two configs gets unrelated keys.
- **Tombstones.** A push that drops a committed path carries the stored commitment, recomputed by the client from the value it saw. The server lets a stored key vanish only against a matching tombstone, so deleting a value requires knowing it.
- **High-water mark.** The CLI records the highest version it has pulled or pushed per config in its token file and refuses a pull below it.
- **Key scope.** Every leaf key, the field-commitment key and the pointer-blinding key derive from the content key and the config's binding, so a leaf key opens one leaf of one config at one content-key version, and a content-key rotation retires every leaf key cut under the old one.

The server and every client refuse an envelope in any version other than 5. A pull from a client that predates the `x-config-envelope` header answers 426 `CONFIG_ENVELOPE_UNSUPPORTED`.

**Residual risk.** A device that has never seen a newer version has nothing to hold the server against. Freshness against a malicious server needs an external witness, which this design does not have.

## Layers at rest

```
At rest: orgEnc( contentKeyEnc( sdkEnc( document ) ) )
```

- **SDK layer.** `sdk_derived = HKDF(sdkMaster, epoch)`, `epoch = floor(push_time / 300)`. The server re-derives it on pull from the stored epoch and refuses a push sealed more than one window from its current epoch. It stops a holder of the CEK and a blob who has no valid config token; it does not stop the server.
- **CEK layer.** Each leaf's leaf key, derived from the config's content key, which is wrapped under the CEK. Out of the server's reach.
- **Org-passphrase layer.** Added by the server before the blob is stored.

### The layer-3 server key

The org passphrase is stored in `config_stores.server_recoverable_org_passphrase`, sealed under a server key that never enters the database.

- **The key.** Each account Worker holds its own Worker secret, `ACCOUNT_CONFIG_SERVER_KEY`. Every channel and region has a separate key.
- **The seal.** AES-256-GCM under `HKDF-SHA256(key, salt "rediacc-config-server-v1", info "server-encryption")`, imported non-extractable, with AAD `csk1|<storeId>`. The stored form is `csk1.<kid>.<base64(iv || ct)>`, where `kid` is the first 8 hex characters of `HMAC-SHA256(key, "kid")`.
- **No fallback.** A Worker without the key refuses every layer-3 operation with `ConfigServerKeyMissingError` (HTTP 503). A row in any other form, or a `csk1` row whose kid or tag does not verify, is refused with `ConfigServerKeyMismatchError`. The only built-in key is a constant that `resolveConfigServerKey` returns under `TEST_MODE`, confined by `check:ci-config-server-key-constant` to `private/account/src/services/config-server-key.ts`.

## Agent grants

An agent grant hands an MCP agent the leaf keys of one config's scope, never the CEK or a content key (`packages/shared/src/config-crypto/agent-grant.ts`). The browser cuts the slice from the content key it opened (`scopedPointers` over the grant's machines and repositories), draws a 32-byte secret `S` and shows it once as the bearer `rmcp_<grantId>.<base64url(S)>`. A grant lives 7 days by default and 30 days at most, reaches one config, and belongs to one region.

| Value | Derivation | Held by |
|---|---|---|
| `authTag` | HMAC-SHA256(S, `rediacc-agent-grant-auth-v1`) | the account server stores SHA-256(authTag) only |
| `K` | HKDF-SHA256(S, salt grantId, info `rediacc-agent-grant-wrap-v1`) | derived by the command service from the bearer |
| slot key | HKDF-SHA256(K, salt grantId, info `rediacc-agent-grant-slice-v2\|grantId\|storeId\|cekGeneration\|configId`) | derived by the command service from the bearer alone |
| intent key | the leaf key of the pseudo-pointer `#agent-intents/<grantId>` | derived by the browser from the content key; carried in the grant's slice |

The slot key wraps the grant's slice: the leaf keys of its scope, the version they were cut from, the policy keys of the grant's config and of the org-level config, and the intent key. The wrap's AAD pins it to its grant, store, config, team, content-key version and CEK generation, so a wrap moved elsewhere or carried past a key change does not open. No server secret takes part: the bearer alone unwraps it, and the account server holds only the wrap and the tag hash. Every dangerous command an agent proposes waits for a person's approval ([Approvals](#approvals)).

**Config changes.** A grant's call runs on its own copy of the document, and the call's net change leaves as write intents. The service seals them under the intent key (`packages/shared/src/config-crypto/agent-intents.ts`, AES-256-GCM with AAD `rediacc-agent-grant-intents-v1` NUL canonical({grantId, storeId, configId, teamId or null, configKeyVersion, requestId})) and posts the sealed set to `POST /agent-grant-intents` with the grant id and auth tag. The account server stores it unread in `agent_grant_intents`, at most 50 undecided sets per grant. The grant's person sees the sets on the Agent grants page; the unlocked browser derives the intent key again, opens each set, and shows what it sets and deletes. Approve checks the set against the grant's scope over the newest copy, applies it and pushes with compare-and-swap; Decline drops it. Either decision deletes the row, an undecided row is swept 30 days after it arrived, and a set sealed before a content-key change cannot be opened after it and can only be declined.

A leaked bearer opens the leaves of that one grant's scope, as its user, until it expires or is revoked; the CEK and the content key are never derivable from it, and its config changes save only once a person approves them.

## Policy record

The authorization policy (which commands each user and team may run, on which machines and repositories, with the grand-repo and cluster-operation switches, and the approval settings) is a separate record per config entry in `config_policies`, keyed by store and config, with a `version` and a `cek_generation` (`packages/shared/src/config-crypto/policy-record.ts`). A pushed config cannot carry `policy`.

- **Key.** HKDF-SHA256(CEK, empty salt, info `rediacc-policy-key-v1` NUL canonical({storeId, configId, teamId or null, cekGeneration})).
- **AAD.** `rediacc-policy-aad-v2` NUL canonical({v: 2, storeId, configId, teamId or null, version, cekGeneration}). A blob served for another pointer, an older record replayed under a newer number, or a blob from another generation fails the tag.
- **Who reads.** Every member through the team read rule, and every command service serving them (`GET /:id/policy`).
- **Who writes.** `PUT /:id/policy` behind a session, 2FA, an elevated session and an approval. For the org-level config an org owner or admin; for a team's config that team's `team_admin` or an org owner or admin.
- **Evaluation.** The effective policy is the org policy as a ceiling narrowed by the team policy (`packages/shared/src/policy/merge.ts`): allow lists intersect, deny lists union, switches AND. Every caller, human or agent, decides through the one `decide` function.

## Storage

Metadata lives in D1 (or BetterSQLite3 self-hosted); blobs live in R2 (or RustFS), one bucket per deployment and region:

```
s/{storeId}/{teamId | _default}/{configId}/
  v/42-<uuid>.enc     ← current
  v/41-<uuid>.enc     ← archived versions (newest 100 kept, and any under 9 months old)
```

Every push writes a key of its own, so a push never overwrites a blob a row points at. Each row names its blob key, and every read uses the recorded key. Every prefix delete is checked against the deleting store's own `s/{storeId}/` (`private/account/src/services/config-blob-keys.ts`).

The plaintext envelope in D1:

```json
{
  "envelopeVersion": 4,
  "id": "config-id",
  "version": 42,
  "teamId": "team-uuid",
  "sdkEpoch": 5913166,
  "configKeyVersion": 1,
  "cekGeneration": 3,
  "wrappedConfigKey": "...",
  "lastModified": "2026-03-19T20:00:00Z",
  "commitments": { "alg": "HMAC-SHA256", "fckSalt": "...", "fields": { "<blinded key>": { "hmac": "...", "kind": "string" } } }
}
```

### What syncs

Everything in a config syncs except these device-local pointers: `/schemaVersion`, `/version`, `/remote`, `/encryption`, `/renetPath`, `/credentials/masterPasswordVerifier`, and the login fields `/account/accountServer` and `/account/e2ePublicKey`. `state` syncs in full, including every repository's network ID.

### Versions and restore

Every push archives the replaced version (the newest 100 are kept, and any under 9 months old). `rdc vault versions` lists them; `rdc vault restore <version>` publishes that version's content as a new version on top of the current one, through the ordinary compare-and-swap push, so no version number moves backwards. The server records `config.version.restore`.

## Flows

### CLI enrollment (server relay)

The CLI and the browser never talk to each other. The account server relays one sealed blob, and an ephemeral X25519 key pair keeps it unreadable to the server. The CLI must be signed in (`rdc auth login`).

1. The CLI creates an ephemeral key pair, a nonce `N` and a poll secret `S`, and registers a device code bound to its user with the hashes of the key, `S` and `N`.
2. It prints a link `<portal>/config-remote#code=D&key=...&nonce=N` and a pairing code `P` (the first 60 bits of SHA-256 of the key). The fragment is never sent to a server.
3. The person opens the link signed in as the same account and types `P`; the page compares it with the code derived from the key in the link.
4. The person unlocks with an unlock key. The browser creates a device secret, wraps the CEK under `HKDF(device_secret ‖ server_secret)` as a device slot, and seals the device secret, a config token, the `storageKeyId` and `N` to the CLI's key.
5. The CLI claims the blob (deleted on the first claim), checks `N`, stores the device secret in native secure storage and the token in its token file.

| Value | Defends against |
|---|---|
| Link fragment | A third party who learns the code from a log and forges a handoff |
| `keyHash` stored at creation | A link tamperer who swaps only the key |
| Bound user | Another account completing the request |
| Pairing code P | A swapped whole link |
| Nonce N, sealed inside the blob | A forged blob written by a relay or database insider |
| Poll secret S | A third party racing the claim |

The request lives for 10 minutes; a user holds at most 5 pending requests. Ctrl+C deletes it.

### Push

A push is two requests under one token lease: `POST /configs/session` returns the rotated token, the store's `server_secret` and the current epoch's SDK key; the CLI opens the CEK through its device slot, commits fields, seals each leaf's two client layers under the v5 leaf AAD, and sends `PUT /configs/:id` with the version it replaces. The server checks the token, IP, envelope version, epoch window, version and tombstones, adds the org-passphrase layer, writes a new blob key, and moves the row by compare-and-swap. A losing push gets a 409 whose body carries `currentVersion`, `lastModified` and `updatedBy`, so the client can name the other version and its author. The CLI then replays its edit on the fresh copy through a leaf-level 3-way merge (base, local, remote) shared by the CLI and the portal: disjoint leaf edits both survive, and a leaf changed on both sides keeps the local value in the CLI and asks the person in the portal editor. The push records the acting member as the version's author.

### Pull

A pull is one request: `GET /configs/:id` returns the rotated token, the store's `server_secret`, the SDK key of the stored epoch, the blob and the envelope. The CLI rebuilds the AAD from its own pointer, opens both layers, refuses a version below its high-water mark, and updates its sealed local cache.

Heads ride on the notice bell's poll: `GET /portal/notices/unread-count` also returns `configHeads`, a list of `{ configId, teamId, version, lastModified, updatedBy }` for the configs the caller may read, with no config token minted. A portal tab that is unlocked and sees a head above its loaded version pulls the newer copy by itself and shows a toast naming the version, the author, the age and the first changed pointers. A locked tab only says the config changed. An editor with unsaved changes keeps its draft, shows that a newer version exists and merges on save. The CLI does not poll: its push 409 is the check, and `rdc vault status` lists the store's configs once to show the server head.

### Offline

A remote config keeps a read cache that is sealed at rest under an OS-keyring key (see *Sealed local cache*). When the server is unreachable, reads are served from it with a staleness warning; writes fail closed, with no offline queue. The server's current version is unknown while offline, and the warning and `rdc vault status` say so.

## Sealed local cache

A remote-enabled config is sealed on disk by default. The config file is the read cache, and every secret it holds (credentials, SSH keys, passwords) is stored as ciphertext. Public fields (machine lists, repository names) stay readable, so listing and `config show` need no key and never touch the keyring.

- **Modes.** `encryption.mode` is one of `plaintext`, `master-password` (the earlier local-only mode), `keyring` or `keyring+master-password`. The two keyring modes are the sealed state of a remote config. The mode, the keyring entry name (`keyringId`), the KDF parameters and the opt-out flag live under `/encryption`, which is device-local and never syncs.
- **Key source.** A random 32-byte key is kept in the secure store (the table under *Client-side secure storage*) under `keyringId`. With a master password stacked on top, the field key is derived from both the keyring key and a PBKDF2-SHA256 (600000 iterations) key of the password. Each sealed field is an AES-256-GCM blob whose authenticated data names its pointer and `keyringId`, so a blob cannot be moved to another field or another key.
- **Sealing on the next write.** A remote config in `plaintext` or `master-password` mode is upgraded on its next write, a cache refresh included. The new key is stored in the secure store before the file is renamed into place, and the `.bak` copy is overwritten with the sealed bytes, so no plaintext copy stays behind. A local-only config is never sealed this way.
- **Opt-out.** `rdc config seal off` keeps a config unsealed and sets `sealOptOut`; `rdc config seal on` clears it and seals at once. `rdc config seal status` shows the state. `rdc config master-password set|change|remove` manages the optional password.
- **Key loss.** The keyring entry can disappear (a keyctl reboot, a cleared keyring) or no longer authenticate the blobs. The CLI then pulls the config from the store, drops every sealed leaf of the old file, mints a new key, seals the fresh copy and prints one notice. Every sealed leaf is restorable because no device-local pointer is sealed. Offline, public reads still work and a secret read fails with a message naming `rdc vault refresh`. When the passkey slot secret is gone too, the re-enroll message applies and the re-enroll seals under a new key.
- **File store refusal.** With `REDIACC_SECRET_STORE=file` the key would rest in plaintext beside the config, so the CLI does not seal. The write proceeds in the current mode, one line on stderr gives the reason, and `rdc config seal on` exits 2.
- **Token files.** The config token file (`.tokens/<name>.json`) seals the token, `fckSalt`, `configKey` and `policyContext` under a key derived from the slot secret, so the token stays usable for the re-pull after a key loss. The anti-rollback counters (`highWater`, `envelopeVersion`, `cekGeneration`, `policyHighWater`) stay plaintext: they are not secret, and sealing them would let a key loss reset them. For a sealed config, `api-token-<name>.json` keeps `serverUrl` in plaintext and seals `token` under a key derived from the keyring key; after a key loss, `rdc auth login` mints a new one. `REDIACC_TOKEN` is unaffected.
- **Lifecycle.** `vault disable` unseals the config (to `master-password` when stacked, else `plaintext`) and deletes the keyring entry; `config delete` deletes it too.

## Config tokens

Each request rotates the token (three uses allowed, for retries). The first use binds it to the client's IP, and each token lives 7 days from the request that minted it. The server stores its SHA-256 hash, and each token seals the org passphrase for its next use. An expired, used-up or address-moved token is renewed by the CLI through the login token (`POST /configs/device-token/refresh`, scope `config:enroll`), whose own IP rebind takes a TOTP code. The renewal carries no key material.

## Client-side secure storage

The CLI keeps its device secret in platform-native secure storage, never in the token file (`packages/cli/src/utils/secure-storage.ts`). The server-issued `storageKeyId` names the entry.

| Platform | Mechanism | Persists reboot | Protection |
|---|---|---|---|
| Linux, with a session bus | Secret Service (`secret-tool`; GNOME Keyring or KWallet) | Yes | Encrypted by the keyring, unlocked with the login session |
| Linux, otherwise | Kernel keyring (`keyctl`, user keyring `@u`) | No | Kernel memory, per user, no expiry set |
| macOS | Keychain (`security`) | Yes | OS encryption, optional Touch ID |
| Windows | DPAPI (`CurrentUser`) | Yes | Tied to the Windows account |
| Opt-in `REDIACC_SECRET_STORE=file` | `secure-keys.json` in the state directory (0o600) | Yes | File permissions only |

- **A native backend is proven before use.** Selection stores, reads back and removes a throwaway key once per process.
- **The Linux read needs possession.** A process reads a key in `@u` only when its session keyring links `@u`. Where it does not (a systemd service with a private keyring, a CI job), the proof fails and the CLI refuses, naming `keyctl link @u @s`. The CLI never links it itself.
- **Nothing falls back on its own.** A failed proof, a missing tool or a platform with no native backend ends with `SecureStorageUnavailableError` before anything is stored. `REDIACC_SECRET_STORE=file` is the only way to select the file backend.
- **Keys are allowlisted.** Every backend refuses a `storageKeyId` outside `[A-Za-z0-9:_-]{1,200}`.
- **No secret on a command line.** Every backend hands the value to its tool on standard input.

| | Linux | macOS | Windows |
|---|---|---|---|
| Location | Key of type `user` in `@u` | Generic-password items, account `storageKeyId`, service `rdc-config` (`rdc-config:N` for part N) | `%LOCALAPPDATA%\rediacc\keys\<sha256 of storageKeyId>.dpapi` |
| Stored form | UTF-8 bytes | `rdc-b64.<parts>.<base64>`, split at 3072 base64 characters per item | JSON `{"key", "blob"}` with the base64 DPAPI blob |
| Write | `keyctl padd user <key> @u`, value on stdin | `security -i`, one `add-generic-password` line per item on stdin | Fixed Windows PowerShell 5.1 script, base64 on stdin |
| Read | `keyctl search`, then `keyctl pipe` | `security find-generic-password -w` per item, base64 decode | The same script, base64 out behind an `rdc-dpapi:` marker |

`secure-storage.native.test.ts` runs the real module on each operating system in the `Quality / Secure Storage` job with `SECURE_STORAGE_REQUIRE_NATIVE=1`, where an unreachable native backend fails rather than skips. `secure-storage.tools.test.ts` pins the exact scripts, arguments and payloads against stand-ins on Linux.

## Portal unlock session

The browser holds the CEK in one SharedWorker custodian per origin (`web/src/lib/config-session/hub-core.ts`, run by `config-session.worker.ts`), keyed by scope `<userId>:<storeId>`.

- **Inside the worker.** The CEK is a non-extractable `CryptoKey` that never leaves the worker. Pages send decrypt and encrypt requests over their same-origin MessagePort and receive only what they asked for.
- **Masked secrets.** Pages show secret values masked. A person reveals one value at a time; it masks again after 2 minutes.
- **One unlock for every tab.** A tab that opens or reloads joins its scope and is ready with no prompt. A lock in any tab locks every tab.
- **Idle lock.** One idle timer per scope; activity in any tab resets it. A member chooses 5 minutes to 4 hours (default 30), and an owner or admin sets the organization maximum (`config_stores.max_idle_lock_minutes`, default 240). `GET /configs/session-policy` reports the values.
- **What a lock ends.** The key, every command service session of the scope, and Dangerously allow.
- **One unlock for every store.** Under [team isolation](#team-isolation) one unlock opens every store the person belongs to, each in a scope of its own.
- **Last tab.** When no tab is left, the key is kept for a 10 second grace, then dropped.
- **Nothing persists.** No storage API holds the CEK or a key that unwraps it.
- **Fallback.** Where SharedWorker does not exist (Safari on iOS), the custodian runs inside each tab, and each tab unlocks on its own.
- **Content security policy.** `script-src 'self'` with no inline script and no `eval`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'` (`workers/account/src/security-headers.ts`).

What no design can stop: developer tools in a person's own unlocked browser, a script running in the page while unlocked, a malicious web app served by an untrusted server, and a browser extension with access to the page.

## Recovery

| Scenario | Recovery |
|---|---|
| Lost device, passkey synced by its provider | The same passkey on a new device unlocks as before |
| Lost unlock key, a second unlock key held | Unlock with the second key, then add a replacement |
| Lost unlock keys, recovery kit held | Unlock with the recovery code, then enroll a new passkey |
| Lost unlock keys and kit | An owner or admin re-adds the member |
| Last key holder loses everything | Unrecoverable by design; the safety net and the second-key prompt exist to prevent it |
| Server database lost | Restore from backup |

## Authentication requirements

| Operation | Needs |
|---|---|
| Store setup, member add or remove, key change, store deletion, policy write | 2FA, an elevated session and an approval |
| Dangerous command | An approval, or Dangerously allow |
| Push and pull | A valid config token |

## API endpoints (account server)

Every route that names a config, and the list, passes the [Team scoping](#team-scoping) check first.

```
SETUP
  POST   /configs/setup                   Create the store (elevated, 2FA)

CRYPTO OPERATIONS (return the rotated token and the member's key material)
  POST   /configs/session                 Current epoch key (first request of a push)
  GET    /configs/:id                     Pull
  PUT    /configs/:id                     Push: v5 only, epoch within ±1 window, compare-and-swap
  GET    /configs/:id/versions/:v         Read one archived version

OTHER
  GET    /configs                         List configs (metadata only)
  DELETE /configs/:id                     Delete a config and its blobs (elevated)
  DELETE /configs/store                   Delete the store (owner, elevated, 2FA)
  GET    /configs/:id/versions            Version history
  POST   /configs/device-token/refresh    Renew a device config token (scope config:enroll)
  GET    /:id/policy, PUT /:id/policy     Read and write the policy record

MEMBERS
  POST   /configs/members                 Seal the CEK to a new member (elevated, 2FA)
  DELETE /configs/members/:userId         Remove a member (elevated, 2FA)
  GET    /configs/members                 Members with their verification codes

MEMBER KEYS AND KEY CHANGE
  GET    /configs/keys/members            Every member's key, code and verification mark
  GET    /configs/keys/me                 Own key, wraps and pending seal
  PUT    /configs/keys/me                 Register own key or add wraps
  POST   /configs/keys/me/replace         Replace own key (elevated)
  POST   /configs/keys/catch-up           Re-wrap own slots under the current CEK
  POST   /configs/keys/seals              Seal the current CEK to one member (owner, admin)
  PUT    /configs/keys/verifications/:userId     Mark a member's code verified (owner, admin)
  DELETE /configs/keys/verifications/:userId     Clear the mark
  PATCH  /configs/keys/settings           Re-invite after a key change (owner, admin, elevated, 2FA)
  POST   /configs/key-change/begin        Snapshot for a key change (owner, admin, elevated, 2FA)
  POST   /configs/key-change/complete     Commit the key change (owner, admin, elevated, 2FA)
  GET    /configs/key-change/status       Members still catching up (owner, admin)

TEAM ISOLATION (owner, elevated, 2FA, unless noted)
  POST   /configs/isolation/options       A passkey challenge bound to the org and the target state
  POST   /configs/isolation/begin         Start turning isolation on or off (passkey assertion)
  GET    /configs/isolation/plan          What each remaining team holds
  POST   /configs/isolation/team/:teamId/store          Make the team store
  POST   /configs/isolation/team/:teamId/import         Write the re-encrypted versions
  POST   /configs/isolation/team/:teamId/commit         Read back and record the team as moved
  GET    /configs/isolation/team/:teamId/slots          The owner's slot in a committed store
  PUT    /configs/isolation/team/:teamId/recovery-slot  Replace the owner's recovery slot there
  POST   /configs/isolation/finish        Purge the old copies and set the state (passkey assertion)
  POST   /configs/isolation/abort         Go back to the state before begin
  GET    /configs/isolation/status        The state and the teams left (owner, admin)
  GET    /configs/isolation/stores        The caller's own team stores (any member)

AGENT GRANTS AND UNATTENDED SLICES
  POST   /agent-grants                    Record a grant's slice wrap and tag hash (elevated, 2FA)
  GET    /agent-grants, /agent-grants/org Own grants; every grant of the store (owner, admin)
  DELETE /agent-grants/:id                Revoke a grant
  POST   /configs/agent-session           Open a grant (command service, proxy:exec)
  POST   /agent-grant-intents             Store one call's sealed config change (command service, proxy:exec)
  GET    /agent-grant-intents             Own grants' undecided changes
  POST   /agent-grant-intents/:id/resolve Record approve or decline and drop the change
  GET    /portal/executor-slices/recipient  The service's signed encryption-key statement (owner, admin)
  GET    /portal/executor-slices          The org's unattended slices, without the sealed payload
  POST   /portal/executor-slices          Record an approval (owner, admin, elevated)
  DELETE /portal/executor-slices/:id      Revoke a slice
  GET    /portal/executor-slices/:id/sealed, /:id/configs   The recipient reads its slice (proxy:exec)
```

## Audit logging

Config events go to `event_log` with a hash chain per organization and day.

| Event | Severity |
|---|---|
| `config.push`, `config.pull`, `config.version.read` | info |
| `config.delete`, `config.version.restore` | warning |
| `config.member.added`, `config.member.accepted` | info |
| `config.member.removed` | warning |
| `config.key.changed` | warning |
| `config.recovery.unlock` | warning |
| `config.approval.granted`, `config.approval.refused` | info |
| `config.dangerous_mode.on`, `config.dangerous_mode.off` | warning |
| `config.host_identity.recorded` | info |
| `config.machine_access.cutoff` | critical |
| `config.auth.team_forbidden` | info |
| `config.auth.ip_mismatch` | critical |
| `config.store.delete` | critical |

Critical events notify the organization's admins by mail.

## Deletion

- **One config.** `DELETE /configs/:id` removes every blob under the config's prefix and its rows, and logs `config.delete`.
- **The store.** `DELETE /configs/store` (owner, elevated, 2FA) removes every blob under `s/{storeId}/`, every row, `sdkMaster` and `server_secret`, and logs `config.store.delete`. Local plaintext config files on members' machines are unaffected.

## Access interfaces

- **Portal.** `/account/config-setup` (setup), `/account/config-storage` (status, unlock keys, approval keys, lock settings), `/account/config-storage/members` (members and verification codes), `/account/config-storage/machine-secrets`.
- **CLI.** `rdc vault enable` (link and enroll this device; `--machine-secret <id>` for a headless box), `rdc vault disable` (`--local` without the server), `rdc vault refresh`, `rdc vault status`, `rdc vault versions`, `rdc vault restore <version>`, `rdc vault rotate-key`. Uploads are implicit once a config is linked.
- **API.** Config routes use the rotating `X-Config-Token` header; portal routes use session cookies, with 2FA and an elevated session for changes.

## Hosting compatibility

| Concern | Cloudflare Workers | Node.js standalone |
|---|---|---|
| Metadata DB | D1 | BetterSQLite3 |
| Blob storage | R2 | RustFS (S3-compatible) |
| Transactions | `batch()` only | Full transactions |
| Crypto | Web Crypto | Web Crypto (`crypto.subtle`) |
| Token rotation atomicity | Two-phase write: new token first, then delete the old | Single transaction |
