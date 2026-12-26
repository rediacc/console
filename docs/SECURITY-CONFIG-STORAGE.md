# Config Storage Security Architecture

This document states how config storage keeps an organization's configs secret, who holds which key, how dangerous actions are approved, and what the design cannot stop. [DESIGN-CONFIG-STORAGE.md](DESIGN-CONFIG-STORAGE.md) carries the formats, routes and flows.

## The hard rule

One organization key, the CEK, encrypts every team's configs. The server stores only ciphertext and never holds the CEK, a member's unlock secret or a member's private key, so it never decrypts a config. Every design choice below keeps that rule.

## Keys and who holds them

| Key | What it opens | Held by |
|---|---|---|
| CEK (organization key) | Every config's content key and policy key | Each current member, sealed to their personal key pair; never the server |
| Per-config content key | One config | Wrapped under the CEK inside that config's envelope |
| Leaf key | One leaf of one config (one machine, one repository) | Derived from the content key; travels only inside a sealed slice |
| Personal key pair (X25519) | The member's sealed copy of the CEK | The member; the private key is wrapped by each of the member's unlock keys and by the recovery code |
| Unlock key or recovery code | The member's personal private key | A passkey that produces a PRF secret, or the recovery code |
| Approval key | Nothing; it signs approvals | Any passkey |
| Server secret | Half of every machine-secret wrap | The server, served only to current members |
| SDK key and org passphrase | The two server-side layers around the CEK layer | The server |
| Command service identity key (Ed25519) | Proves a hosted command service is genuine | The deployed service; the public half is pinned in the web app and the CLI |
| Machine authority (SSH CA, Ed25519) | Signs short-lived machine passes and the signed authority notices machines apply | Owners and admins; the private key is sealed to each one's personal key pair, never the server |

## Passkey roles

A person holds two kinds of passkey, and one passkey can fill both roles.

- **Unlock key.** A passkey that can produce a PRF secret: a YubiKey or other FIDO2 key, a phone over QR, iCloud Keychain, Google Password Manager or 1Password. Its PRF output, joined with the store's server secret, unwraps the CEK, and on its own it unwraps the member's personal private key, which opens the seals of a new CEK. An unlock key opens the config.
- **Approval key.** Any passkey, Bitwarden included. It produces only a signature, which approves one dangerous action. It never opens the config.

By default the unlock key also serves as the approval key. A person, or the organization for everyone, can require a separate approval key, so a stolen unlocked laptop cannot approve anything without a second device. A passkey approves once the person holds an unlock method on some store: one added while accepting an invite raises no session and approves no action until the invite is accepted.

Every member holds a recovery code (`RC1-`, 160 random bits), which also opens the config, and is asked to add a second unlock key, so losing one device never locks anyone out. The server refuses a removal that would leave the store with fewer than two key holders and no recovery code.

A change to these keys takes a passkey tap over exactly that change, on top of the session. That covers adding, replacing or removing an unlock method, adding or removing a separate approval key, binding or clearing a passkey, registering or replacing the member's personal key, and turning on or off either policy of the store, the passkey requirement and the separate approval key. The tap for a policy names the policy and its new value, and turning the approval-key policy off takes an approval key. Three flows need no tap, because the person holds no unlock method on the store's current key yet or changes none: a first-time member accepting an invite, a member re-invited after a key change, and a slot catching up after a key change under the secret it already has. A membership is accepted once, and the accept stores every unlock method in one step or none, so an accept that stopped halfway is simply repeated. A new unlock method is stored together with the member's personal private key wrapped under it, or not at all.

Three changes take an authenticator code, because the person has no key the tap could come from:

- **A first passkey, or a new recovery code, for a member who holds no passkey on any store.** It takes a fresh code from the authenticator app, plus an answer that only the member's personal private key can give, which the browser computes after opening that key with the recovery code. The answer fits one change: the store, the unlock method, the member key, the generation of the store's key and the browser session. It is good for five minutes and one attempt, and a wrong answer uses it up. A mistyped code leaves the new passkey good: the browser answers a new challenge and sends the same passkey with the next code. A member who never registered a personal key cannot give it: an owner removes them from the store and invites them again.
- **A first separate approval key, where the organization requires one.** The member's unlock key of that store taps this one change, and a fresh code from the authenticator app comes with it. The unlock key approves nothing else under that policy.
- **Clearing a passkey whose setup never finished, where the organization requires a separate approval key and the member holds none.** It takes a fresh code from the authenticator app. A member who holds a passkey that may approve taps instead, and a passkey that opens the store is not cleared this way.

Backup codes are refused in all three, and none raises the session. After a key was added or replaced an event is written, the member and the organization's other owners and admins get a mail, and the member's other browser sessions are signed out.

## Approvals

A dangerous command is one that changes or deletes data on a machine or repository, as the command contract marks it.

- **Safe mode (default).** Each dangerous command asks for one tap of the approval key. The approval signs a digest of exactly that command (command, parameters, target, session, a nonce and an expiry), and the command service runs it once. A changed parameter or a replayed approval is refused.
- **Dangerously allow.** The organization turns this on (it is off by default). A person then enables it for a chosen time between 15 minutes and 8 hours, with one approval. While it is on, a banner shows on every page, and it ends early when the config locks.
- **Always asks.** Changes to grand repositories and whole-repository deletions ask for an approval in every mode. Every command an AI proposes asks for its own approval, in every mode.
- **Scheduled routines.** Security and CVE checks, backups and health checks run unattended only for the fix types an admin approved in advance, and only on the machines and repositories approved for them. Anything else waits for a person.

## Key change

Each member has a personal key pair, unlocked by their own unlock keys. When an admin changes the organization key:

1. The admin's browser creates a new CEK and seals it to every current member whose code the admin typed. Everyone else is invited again, and removed members receive nothing.
2. Every per-config content key, policy key and archived version is re-keyed under the new CEK, and the server secret is replaced. Machine secrets and agent grants end and are issued again.
3. Members open the new key with their existing unlock keys and type the vault code the admin reads out. An admin who did not type their recovery code saves a new recovery kit before anything is changed.

The member's code is made in the member's own browser from their private key and is read out over a call or in person; the vault code is the same for everybody who holds the vault. The server sends neither. An organization can choose **re-invite after a key change** instead, in which case every member joins again through an invitation.

## The command service

The command service (the executor) runs CLI commands for the web console. It is hosted per region, or self-hosted with `rdc serve --mode daemon`.

- **Proven identity.** Each session starts with an offer the service signs with its identity key. The browser and the CLI verify it against the keys pinned in their own code, and check the session, organization, target and expiry before sealing anything to it. A refusal carries a stable code (`EXECUTOR_IDENTITY_BAD_SIGNATURE`, `EXECUTOR_IDENTITY_UNKNOWN_KEY`, `EXECUTOR_IDENTITY_WRONG_TARGET` and the like).
- **Bound sessions.** What the browser seals is bound to the session, the organization and the target, and opens nowhere else. A session ends after 30 minutes idle and after 8 hours at most.
- **Sealed end to end.** Every command and its output travel sealed between the browser and the service, so the account server and the edge relay only ciphertext.
- **Only what a command needs.** The hosted service receives, per command, only the secrets that command needs (one machine's address and key, one repository's credential), and drops them when the command ends. An AI chat turn is the exception: it carries the whole config, held until the answer and every job or background task it started have ended. Unattended work receives only the machines and repositories approved for it.
- **Known machines only.** The service refuses a machine with no recorded host identity (`SSH_HOST_KEY_UNPINNED`). An admin records it once: the console scans the machine's host key and the admin confirms the fingerprint.

## The claim

The claim has two tiers, and the console states both (`TrustClaim.tsx`, on the Permissions page and the console landing):

1. **Storage and relay.** Rediacc servers and Cloudflare store and relay only sealed data and cannot read configs.
2. **The hosted command service.** A hosted command service opens only the part of the config that a command needs, for that command. For the AI chat it opens the whole config, the keys of the AI providers included, while it works on an answer or on a task that the answer started. A self-hosted service and the CLI run on the organization's own hosts, so no Rediacc system sees a config there.

What the claim does not cover:

- **A served web app.** A server that serves a tampered web app can use the key while the config is unlocked ([The browser](#the-browser)). The CLI and a self-hosted console do not depend on the served app.
- **The unlocked browser.** Developer tools and browser extensions in an unlocked browser see what that browser decrypted.
- **Standing access.** An agent grant or an approved unattended slice opens the leaves of its own machines and repositories until it expires or is revoked, not for one command.
- **Metadata.** Servers see which configs exist, their sizes, versions and leaf counts, the path key of each command they relay, and when requests arrive.

## Machine access

People reach machines with machine passes: OpenSSH certificates of about 8 hours, signed by the organization's machine authority. No machine's private key is kept in the config, and machines trust the authority, not individual keys.

- **An admin-held authority.** The authority's private key is sealed to each owner's and admin's personal key pair, so only an owner's or admin's unlocked session can sign with it, and the server stores only the seals. That session also seals the authority to any owner or admin who has no seal yet.
- **Passes signed ahead.** An owner's or admin's unlock signs every member's passes for the organization's horizon, 1 to 30 days (7 by default), one pass per 8-hour window. An owner or admin must therefore sign in at least once per horizon, and the settings page says so; otherwise members run out of passes.
- **Released only to current members.** The server checks every uploaded pass against its key, its principals, its forced command, the authority's source ranges, its window and the horizon before storing it. It releases a pass only to the key's owner, only while that person is a member, only under the current authority and only inside the pass's window. Every issue and every release is audited.
- **What a pass allows.** A pass names its holder (`member:<id>`, `job:<id>` or `agent:<id>`) and a class principal. It carries the organization's source ranges and never forwards an agent or X11. A member pass may open a terminal and forward ports. A job or agent pass runs only the one renet verb it was issued for (`force-command`).
- **What a machine trusts.** Each machine holds one line for the rediacc user: `cert-authority,principals="rediacc-member,rediacc-job,rediacc-agent",from="<ranges>"` followed by the authority's public key. sshd matches the principal list exactly, so a pass without a class principal is refused.
- **Rotation and cut-off.** Every change to the authority is a signed notice with a serial that only grows: installed by hand once, then rotated or cut off by a notice the current authority signs. renet on each machine fetches the latest notice every 5 minutes and applies a newer one signed by an authority it trusts; an admin can also push a notice to a machine at once. A cut-off removes the line, and only a manual reinstall brings it back.
- **The offline window.** A machine that cannot fetch the notice keeps trusting the authority until it can. On such a machine a pass already released stays valid until it expires, about 8 hours at most. A pass signed ahead but not yet released never reaches a removed member.
- **Machine identity.** The command service refuses a machine with no recorded host key. An executor scan returns the host key fingerprint and waits for an owner or admin, who confirms that exact fingerprint; a machine reached over a trusted path (provisioned by rdc, or through a pinned bastion) is recorded without a prompt. A later scan that returns another key drops the record back to waiting and is audited as a change.

## Removing a member

The member's unlock keys, personal key, seals, pending invitations and tokens are deleted, so their next request is refused. Their pass keys are revoked and any authority seal made for them is deleted, so no further pass reaches them; a pass already released expires within about 8 hours, or ends at once with a rotation or cut-off. What they already pulled stays on their devices; a key change keeps any key they kept from opening later configs.

## Agent grants

An agent grant hands one MCP agent the leaf keys of the machines and repositories its scope names in one config, and the policy keys of its team and organization, never the CEK or a content key. Only the bearer's secret unwraps them; the server holds the wrap and a hash of the bearer's tag. A grant lives 7 days by default and 30 days at most, reaches one config in one region, and does not count as a key holder. Its dangerous commands still wait for a person's approval.

A grant cannot save a config change. Each change its calls make is sealed under a key only the command service of the call and a holder of the CEK derive, waits on the server unread, and is saved only when the grant's person opens and approves it on the Agent grants page. A leaked grant opens its own leaves, as its user, until it expires or is revoked.

## The browser

- The CEK bytes live in one background worker per browser, the session custodian. Every page, the unlocking one included, receives a non-extractable key and cannot export it. Operations that need the bytes (sealing for the command service or a member, wrapping a key slot, opening a run tail or an AI message) run in the worker on a fresh copy that is zeroed when the operation ends. Decrypted buffers in the pages are zeroed after use.
- Every secret value shows masked in the form, the JSON view and the review dialog. A person reveals one value at a time through that value's own control, which asks for an audited one-value grant. Revealing another value masks the first. A value masks again after 60 seconds (sooner when the grant ends sooner), on window blur, when the page becomes hidden, and on lock.
- The web app runs under one strict content security policy, sent by the account Workers, the account app and the on-premise web server: scripts load only from its own origin, with no inline script and no `eval`, and every HTML or script-URL sink takes a Trusted Type.
- The key leaves memory when the config locks: on request, after the idle time the person chose (5 minutes to 4 hours, capped by the organization), or on sign-out.

What no design can stop:

- A person who opens developer tools in their own unlocked browser can read what that browser decrypted.
- A script that runs in the page while the config is unlocked can ask the worker for what the page may see, and can use the non-extractable key for as long as the page is open, though it cannot copy the key out.
- The worker holds one copy of the key bytes while the config is unlocked, so a person with developer tools on that worker reads it.
- A server that serves a malicious web app can read the key once a person unlocks with it. The pinned command service keys and the CLI do not depend on the served app.
- A browser extension with access to the page sees what the page sees.

## Layers at rest

Each config blob carries three layers: the SDK layer (server key, changes every 5 minutes), the CEK layer (the config's content key, under the CEK), and the org-passphrase layer (server key, sealed under a per-Worker secret that is not in the database). The server can remove its own two layers and never the CEK layer. Both client layers authenticate the store, config, team and version, so the server cannot swap or edit a blob undetected, and the CLI refuses a version older than one it already saw.

## Threat model

| Attack | Result |
|---|---|
| Database dump | Ciphertext and wrapped keys only; the org passphrase needs a Worker secret, and the CEK needs an unlock key |
| Full server compromise | The server layers fall; the CEK layer holds, because no CEK, unlock secret or private key is on the server |
| Rewritten key exchange (TLS interception, the edge, the account server) | The substituted key fails the pinned identity check; nothing is sealed to it |
| Substituted machine | Refused: its host key does not match the recorded identity |
| Stolen unlocked laptop | Safe mode still asks for an approval for each dangerous command; the unlock key doubles as the approval key by default, so the laptop alone is stopped only where a separate approval key is required |
| Replayed or altered approval | Refused: each approval covers one command, once |
| Removed member | No new key after a key change; no further machine pass is released, and a released one expires within about 8 hours or ends with a rotation or cut-off |
| Machine that misses the cut-off (offline) | Trusts the authority until it fetches the notice; a pass already released there stays valid until it expires |
| Leaked agent grant | The leaves of its scope in one config, as that user, until expiry or revocation; dangerous commands still ask a person, and config changes save only once a person approves them |
| Lost device | Another unlock key or the recovery code opens the config |
| Malicious web app served | Not prevented; see the browser limits above |

## Audit

Every unlock with a recovery code, approval, key change, member change, host identity record and emergency cut-off writes a hash-chained event, and critical events notify the organization's admins.
