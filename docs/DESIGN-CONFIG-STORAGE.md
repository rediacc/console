# Rediacc Config Storage Provider — Design Document

## Overview

A "rediacc" config storage provider lets teams sync CLI configuration files through the account server. Configs hold highly sensitive data (SSH keys, machine IPs, credentials), so they are encrypted on the client under a key the server never holds. [Security model](#security-model) states exactly what that protects and what it does not; it supersedes any broader "zero-knowledge" wording further down.

## Goals

1. **Client-held key**: the server stores blobs it cannot decrypt on its own (the precise claim is in [Security model](#security-model))
2. **Passkey first**: passkeys (biometric) are the preferred unlock; recovery code slots (and machine secrets, for headless boxes) exist for devices and providers without PRF
3. **Team sharing**: Multiple team members access the same configs
4. **Split-key security**: Neither client nor server alone can derive the encryption key
5. **Rotating tokens**: Stolen tokens self-invalidate on next legitimate use
6. **Cross-platform**: Works on Windows, macOS, Linux via browser-based passkey flow

## Security model

This section describes the system as built. Where an older section below says more, this one holds.

**The claim.** Stored configs are confidential against a compromise of the server's storage and against a passive operator. Every blob is bound to its store, config, team and version, so the server cannot swap one config's blob for another's or edit a blob undetected. The design does NOT protect against an operator who serves malicious portal code, or who withholds the newest version from a device that has never seen it. While an [agent grant](#agent-grants) lives, the executor can reach the CEK-derived keys of one config and two policy records unattended, so a leaked bearer acts as its user on that config until expiry or revocation.

Confidentiality rests on one key, the CEK. The server holds the other two layers' keys: the org passphrase (layer 3, stored server-recoverable under the per-Worker `ACCOUNT_CONFIG_SERVER_KEY`, see [The layer-3 server key](#the-layer-3-server-key)) and `sdkMaster` (layer 1). Layer 2 is the CEK, wrapped per slot under `HKDF(slotSecret ‖ serverSecret)`; the slot secret stays on the device (the OS keyring for the CLI, RAM in the portal).

**What `serverSecret` protects.** It is stored as plain base64 in D1 (`config_stores.server_secret`), not under the org passphrase, and every member reads it (`GET /configs/store-secret`, `POST /configs/bootstrap-session`). It is the server's half of each wrapping key, so a device's own copies (the slot secret in its keyring and the wrapped CEK in its token file) open nothing without one more fetch the server gates on membership. It is not a revocation control, since a member who read it once keeps it, and it adds nothing against a D1 reader, who holds it next to every wrapped CEK: there the slot secret's 160 or more bits carry confidentiality alone.

### What the server can and cannot learn or do

| Area | The server can | The server cannot |
|---|---|---|
| Content | Remove layer 3 (org passphrase) and layer 1 (`sdkMaster`) | Remove layer 2 without a slot secret |
| Metadata | Read the plaintext envelope: config id, team, version, SDK epoch, last-modified time, blob size, the number of committed fields and each one's value kind (string, object, missing, ...), plus request times and client IPs | Read machine, repository or storage names: envelope v3 blinds every commitment key, and a fresh `fckSalt` per push hides which values changed |
| Substitution | Refuse, delay or drop any request | Serve one config's blob as another config's, another team's, another version's or another epoch's, or next to edited commitments: the CEK layer's GCM tag fails |
| Rollback | Serve an old version to a device that never saw a newer one (a freshly enrolled device, or one whose token file was lost) | Serve the CLI a version older than the high-water mark it recorded: the pull is refused |
| Availability | Delete blobs, rows and history | - |
| Portal code | Serve modified JavaScript that reads the CEK or a slot secret out of the browser | - |

A passkey slot (PRF output), a recovery code and a machine secret (160 random bits each) are not guessable this way.

The anti-downgrade and tombstone rules are enforced BY the server, against writers. They stop a member or an agent that does not know a value from deleting or silently dropping it; they are not a protection against the server itself.

### Envelope v3: binding and deletion

Both client-side AES-GCM layers authenticate the same additional data:

```
'rediacc-config-aad-v3' NUL canonical({
  v: 3, storeId, configId, teamId | null, version, sdkEpoch,
  commitments: SHA-256(canonical({ alg, fckSalt, fields })),
})
```

A reader rebuilds it from its own pointer (the CLI's `remote` block, the portal's store and config choice), never from the pull response. The blob HMAC of envelope v2 is retired; the GCM tag covers the blob and its binding.

- **Blinded names.** A commitment key is `base64(HMAC(PBK, pointer))` with `PBK = HKDF(CEK, salt = configId, info = 'rediacc-config-ptr-v1')`. One pointer keeps one key across pushes of a config, so the server's anti-downgrade check still compares keys, and the same name in two configs gets unrelated keys.
- **Tombstones.** A push that drops a committed path carries `commitments.removed[key]`: the stored commitment, recomputed by the client from the value it saw under the stored `fckSalt`. The server lets a stored key vanish only against a matching tombstone, so deleting a machine, repository or storage works, and deleting a value requires knowing it.
- **High-water mark.** The CLI records the highest version it has pulled or pushed per config in its token file (not in the config cache, so clearing the cache does not reset it) and refuses a pull below it. Once it has seen v3 for a config it also refuses a v2 copy.
- **Migration (clean break).** The server refuses a v2 push. A config pull answers 426 `CONFIG_ENVELOPE_UNSUPPORTED` once the stored envelope is v3 and the request either declares an older envelope in `x-config-envelope` or sends no such header; the CLI sends it on every config request, so only a client that predates the header is refused, and it must upgrade rdc. While the stored envelope is still v2, a pull is served as before whatever the header says (or omits), and returns the v2 envelope.

**Residual risk.** A device that has never seen a newer version has nothing to hold the server against, so a server can still hand it an old one. Guaranteeing freshness against a malicious server needs an external witness, which this design does not have.

### Versions and restore

Every push archives the replaced version (the newest 50 are kept). `rdc config remote versions` lists them; `rdc config remote restore <version>` decrypts that version and publishes its content as a NEW version on top of the current one, through the ordinary compare-and-swap push. No version number moves backwards, so every device's high-water mark stays valid. Paths the restored copy lacks are deleted by tombstone, the network-ID allocator keeps the current counter when it is higher, and the server records `config.version.restore`.

### What syncs

Everything in a config syncs except these device-local pointers: `/schemaVersion`, `/version`, `/remote`, `/encryption`, `/renetPath`, `/credentials/masterPasswordVerifier`, and the login fields `/account/accountServer` and `/account/e2ePublicKey` (a login, and a logout, is per device). `state` syncs in full, including every repository's network ID, so a second device of a team opens a repository under the same network ID the first device allocated.

### Pushes, offline reads and tokens

- **Compare-and-swap.** A push names the version it replaces; the server moves the row only if it is still at that version and answers a conflict otherwise. Each version has its own blob key, so a losing push never overwrites a blob anything points at.
- **Offline.** A remote config keeps an encrypted-at-rest read cache. When the server is unreachable, reads are served from it with a staleness warning; writes fail closed, with no offline queue.
  The CLI judges each run as the member the server's session names; the last principal and effective policy it opened are kept in the device's token file and judged with while the server is unreachable, and a device that never opened one is refused offline. A config with no `remote` block is local and works fully offline.
- **Config tokens.** Each request rotates the token (three uses of one token allowed, for retries), the first use binds it to the client's IP, and each token lives 7 days from the request that minted it. A token that expired, ran out of uses or is bound to an address the machine left is renewed by the CLI through the login token (`POST /configs/device-token/refresh`, scope `config:enroll`), whose own IP rebind takes a TOTP code. The renewal carries no key material.
- **SDK epoch.** The server refuses a push sealed more than one 5-minute window from its current epoch. Layer 1 stops a holder of the CEK and a blob who has no valid config token; it does not stop the server, which holds `sdkMaster`.
- **After a CEK rotation.** The other members' config tokens are revoked, and a device still holding the old key is told to re-enable (`rdc config remote enable`) rather than failing with a decryption error.
- **Member removal.** The member's slots, identity, pending handoffs and config tokens are deleted, so the next request is refused. What the member already pulled stays on their device; a copy of the CEK they kept is neutralized only by a CEK rotation.

### Team scoping

Team scoping is server-side access control, not cryptographic isolation (operator ruling E1, 2026-09-25). One CEK encrypts every team's configs and every store member holds it, so the server refuses a member access to another team's configs on every request; the key does not.

The server reads the caller's org role, the team and the team membership on every request, before any config lookup, and decides from the org, the user, the team and the token's scope alone:

| Caller | Org-level config (`teamId` null) | Config of team T in the store's org | T archived | T in another org, or no such team |
|---|---|---|---|---|
| Org owner or admin | read, write, delete | read, write, delete | read only | 404 `team_not_found` |
| Team admin of T | read, write | read, write, delete | 403 | 404 |
| Member of T | read, write | read, write | 403 | 404 |
| Org member outside T | read, write | 403 `team_forbidden` | 403 | 404 |

- **Token scope.** A config token minted from a team-scoped credential carries `scope_team_id`: a team-scoped login token through password enroll, a team-scoped executor token, or a device token minted from a scoped chain. The scope narrows the table of team configs and never widens it; the one admission beyond a team's own configs is the org-level config (`teamId` null): read as below, written as the table says. A scoped chain reaches its own team's configs and the org-level ones, and only while the membership rule still passes. Every read path, password enroll included, admits an org-level config (`teamId` null) of the token's org to a team-scoped token of an org member (operator ruling 2026-10-28), and refuses another team's config and any config outside the org; writes follow the table. Tokens from the portal handoff are unscoped.
- **Revocation.** Membership is never cached into a token, so removal from a team takes effect on the next request with no token revocation. The CLI then purges its offline copy of that config, which does not recall plaintext already copied off the device.
- **Refusals.** Config-token routes answer `403 { error, code: 'team_forbidden', newServerToken }`, because the presented token was already rotated; session routes answer the same code without a token. Each refusal is logged as `config.auth.team_forbidden`. A refusal depends only on what the request sent, so it reveals nothing about whether a config exists.
- **Listing.** `GET /configs`, the executor grant's config list and the portal's `configCount` hold only the configs the caller may read.
- **Push integrity.** A push must name a non-archived team of the store's org; a team id from another org is refused with 404 and nothing is stored.
- **Store-wide by design.** CEK rotation, member management and key slots stay owner/admin operations over the whole store, since the rotating admin re-encrypts every team's config.

**What this does not stop.** A member of team X holds the key that opens team Y's ciphertext, and decrypts it if it arrives some other way: a storage dump or leaked backup, a future authorization bug, or a compromised server. A member removed from a team keeps the key until a CEK rotation, and keeps whatever was already pulled. Isolation between teams, when a deployment needs it, takes one config store per team, each with its own CEK, slots and members. Per-team CEKs inside one store and per-team keys wrapped under the org CEK were rejected: the first costs the most for the same protection, and the second isolates nothing from members.

### Agent grants

An agent grant is a key-holder type beside passkey slots, recovery slots and machine secrets. It hands an MCP agent one config's content key and the policy keys its person would read, without handing it the org CEK (`packages/shared/src/config-crypto/agent-grant.ts`). The browser draws a 32-byte secret `S` and shows it once as the bearer `rmcp_<grantId>.<base64url(S)>`. A grant lives 7 days by default and 30 days at most, reaches one config, and belongs to one region.

| Value | Derivation | Held by |
|---|---|---|
| `authTag` | HMAC-SHA256(S, `rediacc-agent-grant-auth-v1`) | the account server stores SHA-256(authTag) only |
| `K` | HKDF-SHA256(S, salt grantId, info `rediacc-agent-grant-wrap-v1`) | derived by the executor from the bearer |
| slot key | HKDF-SHA256(K ‖ serverSecret, salt grantId, info `rediacc-agent-grant-slot-v1\|grantId\|storeId\|cekGeneration\|configId`) | derived by the executor while it holds both halves |

The slot key wraps three things with AES-GCM: the config's own content key, the policy key of the grant's config, and the policy key of the org-level config (see [Policy record](#policy-record)). The content-key wrap's AAD pins it to its grant, store, config, team, content-key version and CEK generation. A policy-key wrap carries its own label (`rediacc-agent-grant-policy-key-v1`) and names the policy record's pointer beside the grant's config. A wrap moved to another grant, config or pointer, relabelled, presented as the other kind of wrap, or carried past a CEK rotation does not open. The account server holds `serverSecret` and the tag hash and imports only `parseAgentBearer` and `hashAuthTag`; it never wraps or unwraps. Time expiry is not part of the derivation and is enforced server-side.

An agent therefore reads exactly what its person reads: its own config, and the policy records of its own team and of the org. Agent grants and machine secrets do not count as key holders for the safety net.

Residual risk: an executor that holds `S` and the account server's `agent-session` answer can open the grant's one config and its two policy records, and nothing more. The CEK is never derivable from these keys, and what they open sits in the executor's RAM for the grant's lifetime; a leaked bearer acts as its user on that one config until it expires or is revoked.

### Policy record

The authorization policy (which commands each user and team may run, on which machines and repositories, with the grand-repo and cluster-operation switches) is not part of the config document. A pushed config cannot carry `policy`: the schema refuses it, so a member's push changes no executor decision. Each config entry, org-level or per team, has its own record in `config_policies`, keyed by store and config, with a `version` that starts at 1 and an inline `cek_generation` (`packages/shared/src/config-crypto/policy-record.ts`).

- **Key.** The blob is sealed under a per-pointer policy key derived from the CEK: HKDF-SHA256(CEK, empty salt, info `rediacc-policy-key-v1` NUL canonical({storeId, configId, teamId or null, cekGeneration})). A CEK holder derives it on the spot. A holder of one derived key opens that pointer's records under that generation and no other, and never learns the CEK. This is what an agent grant carries.
- **AAD.** `rediacc-policy-aad-v2` NUL canonical({v: 2, storeId, configId, teamId or null, version, cekGeneration}). A reader rebuilds it from its own pointer plus the version and generation the record carries, so a blob served for another store, config or team, an older record replayed under a newer number, or a blob from another CEK generation fails the GCM tag. The version is therefore authentic, and a client-side high-water mark on it is meaningful. A v1 blob does not open.
- **Server layer.** The server adds the org-passphrase layer at rest, as it does for configs. It cannot read the policy.
- **Who reads.** Every member of the store through the config-team read rule, and every executor serving them. The route is `GET /:id/policy` behind a config token.
- **Who writes.** `PUT /:id/policy` behind a session, 2FA and an elevated session, plus a bound passkey when the store sets `requirePasskey`. The role check is the only place the policy changes: for the org-level config an org owner or admin, for a team's config that team's `team_admin` or an org owner or admin. A write sealed under a rotated-out generation is refused with 409 `stale_cek_generation`. History is an audit event, not stored versions.
- **Evaluation.** The effective policy is the org policy as a ceiling narrowed by the team policy (`packages/shared/src/policy/merge.ts`): allow lists intersect, deny lists union, opt-in switches AND, and `allowGrandRepos` as a glob list matches only when an org glob and a team glob both match. A key the org locks is ignored in the team policy and reported. Every caller, human or agent, decides through the one `decide` function, and an agent additionally needs a human opt-in, so an agent acts only where the opt-in AND the policy ceiling allow it.

### Executor write path

A command the hosted executor dispatches runs against the config it pulled and decrypted for the session, and its writes are pushed back to the store (`packages/cli/src/services/serve/config-writeback.ts`). One config-token chain per container instance per (user, team) serializes every store request. The chain is minted writable, and the account server honours that only under a live grant for the session, executor and user and applies the team access table to every push. A push uses compare-and-swap on the version; on a conflict the executor pulls the store's copy and applies the edit again, and a conflict that outlasts every replay fails the write with `CONFIG_CONFLICT`. A write that cannot be saved fails the command before the host job runs, so a `repo create` has saved its registration and credential first.

## Architecture

### Key Hierarchy

```
Passkey (in YubiKey/iCloud Keychain/1Password)
  │
  │  PRF(passkey, "rediacc-secret-v1")
  ├────────────────────────────────────────► passkey_secret
  │                                          (deterministic, never transmitted to server)
  │  PRF(passkey, "rediacc-x25519-v1")
  ├────────────────────────────────────────► user_x25519_private → user_x25519_public
  │                                          (identity key pair for CEK distribution)
  │
  └─ passkey_secret + server_secret (from server DB, encrypted with org passphrase)
       │
       └─ HKDF(passkey_secret || server_secret) → User Wrapping Key (ephemeral, in memory only)
            │
            └─ Unwraps → CEK (Client Encryption Key — random, same for all team members)
                  │
                  └─ Encrypts/decrypts the SDK-encrypted config values (AES-256-GCM)

Server (master SDK never leaves server)
  │
  └─ sdk_derived = HKDF(sdkMaster, sdkEpoch)
       │            (sdkEpoch = floor(push_time / window_seconds))
       │
       └─ Time-windowed key — encrypts plaintext config values
          (different key every 5 minutes, server re-derives for pull using stored epoch)
```

Each user derives **two secrets** from their passkey via PRF with different salts:
- `passkey_secret` — combined with `server_secret` to create the wrapping key for CEK
- `user_x25519_private` — identity key pair for secure CEK distribution between team members

### Client-Side Secure Storage

The `passkey_secret` is stored in **platform-native secure storage**, not in the token file. The server provides a unique `storageKeyId` per user/org/team combination, which the CLI uses to index into the native storage:

| Platform | Mechanism | Headless? | Persists Reboot? | Protection |
|----------|-----------|-----------|-----------------|------------|
| Linux | Kernel keyring (`keyctl`, user keyring `@u`) | Yes | No (memory) | Kernel-level isolation, per-user, no expiry set |
| macOS | Keychain (`security`) | Yes | Yes (encrypted) | OS-level encryption, optional Touch ID |
| Windows | DPAPI (`ProtectedData`) | Yes | Yes (encrypted) | Tied to the Windows login credentials of the user |
| Opt-in (`REDIACC_SECRET_STORE=file`) | `secure-keys.json` in the CLI state directory (0o600) | Yes | Yes | File permissions only, plaintext, never selected on its own |

```bash
# Linux: store in the kernel user keyring, with no timeout; the payload is read from stdin
printf '%s' "$passkey_secret" | keyctl padd user "$storageKeyId" @u

# macOS: store in the default Keychain; the command line is read from stdin, the value armoured
printf 'add-generic-password -a %s -s rdc-config -U -w rdc-b64.1.%s\n' \
  "$storageKeyId" "$(printf '%s' "$passkey_secret" | base64)" | security -i

# Windows: encrypt with DPAPI (CurrentUser scope); base64 in on stdin, base64 out on stdout
powershell.exe -NonInteractive -NoProfile -Command "<fixed script>"
# Saved to %LOCALAPPDATA%\rediacc\keys\<sha256 of storageKeyId>.dpapi
```

The implementation is `packages/cli/src/utils/secure-storage.ts`. Seven properties of it are part of this design:

- **No expiry on Linux.** The key is added to `@u` without `keyctl timeout`. It lives until it is deleted, or until the kernel discards the user keyring (the last process of the UID exits, or the machine reboots). A missing key is fatal for `deriveCek()` and the device enrolls again.
- **A native backend is proven before it is used.** Selection stores, reads back and removes a throwaway key (`rdc:probe:<pid>-<random>`) through the same operations a real secret takes, once per process. "The tool runs" is not the test: `keyctl show @u` passed on a keyring that then refused every read.
- **The Linux read needs possession.** A process reads a key in `@u` only when its session keyring links `@u`. A login session does; a systemd service with a private keyring, and a CI runner job, do not. There `keyctl add` succeeds and the read is refused, so the proof fails and the CLI refuses. The CLI does not run `keyctl link @u @s` itself: the link lands in a session keyring the whole session shares, outlives the CLI, and hands every process of that session possession of every key in `@u`, which a service manager that isolated a unit chose against. The refusal names the command.
- **Nothing falls back on its own** (operator ruling 2026-10-13). On every platform, a native backend that fails its proof, a native tool that cannot be run (`keyctl`, `security`, `powershell`), and a platform with no native backend end the same way: `SecureStorageUnavailableError`, raised before anything is stored, naming what is missing and the opt-in. `config remote enable` checks the storage before any portal link is printed.
- **The file backend is an opt-in, and one variable.** `REDIACC_SECRET_STORE=file` selects the file backend, and only it does: the secret is then plaintext in `secure-keys.json` under the state directory (`$XDG_STATE_HOME/rediacc` on Linux), at mode 0o600, and one notice per process on stderr says so. The variable is a choice of backend, not a permission to fall back: with it set the file backend is used even where the native one works. Any other value is refused.
- **Keys are allowlisted.** `storageKeyId` arrives from the server, so every backend refuses a key outside `[A-Za-z0-9:_-]{1,200}` before any native tool sees it. A key reaches `keyctl` and `security` as one argument or one token, and never reaches PowerShell at all: on Windows it only names the file.
- **No secret on a command line.** Every backend hands the value to its tool on standard input. An argument is readable by other processes of the machine for the life of the child (`ps`, procfs) and is what process-creation auditing records; a pipe is neither.

#### Per-OS storage contract

Every backend returns exactly the string it was given, for any string. What differs is where the bytes rest and how they travel.

| | Linux (`keyctl`) | macOS (`security`) | Windows (`powershell.exe`) |
|---|---|---|---|
| Location | Key of type `user` in `@u`, described by the `storageKeyId` | Generic-password items of the default keychain, account `storageKeyId`, service `rdc-config` (and `rdc-config:N` for part N) | `%LOCALAPPDATA%\rediacc\keys\<sha256 of storageKeyId>.dpapi` |
| Stored form | The UTF-8 bytes of the value | `rdc-b64.<parts>.<base64 of the UTF-8 bytes>`, split at 3072 base64 characters per item | JSON `{"key", "blob"}`: the `storageKeyId` and the base64 DPAPI blob of the UTF-8 bytes |
| Write | `keyctl padd user <key> @u`, value on stdin | `security -i`, one `add-generic-password ... -U -w <part>` line on stdin per item | Fixed script, base64 of the value on stdin |
| Read | `keyctl search`, then `keyctl pipe <id>` (raw bytes) | `security find-generic-password -w` per item, then base64 decode | Fixed script, base64 of the blob on stdin, base64 of the value on stdout |
| Earlier entries | Same bytes as before; still read | A head without the `rdc-b64.` marker is returned as stored, and the next write replaces it | None exist: no write ever succeeded |

- **macOS, why the armour.** `security find-generic-password -w` prints the stored bytes only when every byte is printable; otherwise it prints their hex digits with nothing to mark them, so a value with a newline or a non-ASCII letter came back as hex. The armoured form is printable ASCII, which the tool never rewrites. Hex output is never decoded, so a value that is itself hex digits needs no guess.
- **macOS, why `security -i` and why parts.** `add-generic-password` takes the password as an argument or prompts for it on the terminal. Interactive mode reads whole command lines from stdin, which keeps the value off the process list. A line there holds at most 4095 bytes, and a longer one is cut and its tail run as the next command, so a long value is split across items. The value this CLI stores (44 characters) is one item.
- **macOS, earlier entries.** Every value stored before the armour is base64 text, which cannot begin with `rdc-b64.` (neither `-` nor `.` is a base64 character). The marker therefore separates the two forms without ambiguity for anything this CLI stored.
- **Windows, the script.** Windows PowerShell 5.1 (`powershell.exe`, part of every supported Windows) runs one constant script; PowerShell 7 (`pwsh`) is never called. The script starts with `Add-Type -AssemblyName System.Security`, because on .NET Framework `ProtectedData` lives in `System.Security.dll`, which Windows PowerShell does not load on its own. Without it every call failed with `TypeNotFound`, so no secret was ever stored on Windows and no earlier format has to be read.
- **Windows, encoding.** Input reaches the script through `$input` and output leaves through `[Console]::Out.Write`, both as base64, the output behind an `rdc-dpapi:` marker. Only ASCII crosses either pipe, so no console code page, byte-order mark or line ending can change a byte. `$ErrorActionPreference='Stop'` turns a failure into a non-zero exit, and output without the marker is a failure whatever the exit code. No execution policy applies: a policy governs script files, and `-Command` runs a string.
- **Windows, the file name.** The name is the SHA-256 of the key, and the file records the key, which a read checks. The earlier name replaced `:` with `_`, so `a:b` and `a_b` were one file. A spelled-out key cannot be the name: NTFS folds letter case, and an escape that keeps `A` and `a` apart grows a 200-character key past what a Windows path holds.
- **Windows, what DPAPI protects.** The `CurrentUser` scope ties the blob to the Windows account, so a copied file is useless to another account or machine. A process running as the same user can decrypt it.

#### The contract CI pins

`packages/cli/src/utils/__tests__/secure-storage.native.test.ts` runs the real module with nothing mocked, in the `Quality / Secure Storage` job of `ci-quality.yml`, one leg per operating system. The job sets `SECURE_STORAGE_REQUIRE_NATIVE=1`, under which an unreachable native backend is a failure and never a skip, and it checks a receipt naming the backend that ran.

`secure-storage.tools.test.ts`, beside it, runs in the unit suite on Linux. It drives the macOS and Windows backends against stand-ins for `security` and `powershell.exe` placed on `PATH`, and pins what the module sends: the exact script text and arguments, the payload on stdin and on no command line, the armour and its parts, the file name and content. Whether the real tools accept it is what the macOS and Windows legs prove.

| Platform | Backend selected | Pinned |
|----------|------------------|--------|
| Linux | `keyctl` | Storage contract; cross-process read; the secret is on no `keyctl` command line; after a set, no file under the config, state or cache directory holds the secret; selection leaves no throwaway key behind; a session keyring without `@u` is refused, naming `keyctl link @u @s` and the opt-in, with nothing stored |
| macOS | `keychain` | Storage contract; cross-process read; the secret is on no `security` command line; an entry stored before the armour still reads; a long value spans several items, and a shorter set or a delete leaves none behind |
| Windows | `dpapi` | Storage contract; cross-process read; the key file holds the key and ciphertext, never the secret; keys that differ only in `:` against `_`, or only in letter case, are distinct; a file copied under another key does not answer for it; a value or a damaged file shaped like PowerShell executes nothing |
| Linux, `keyctl` off `PATH` | none | Refused, naming `keyctl` and the opt-in; no file is written |
| Linux, `REDIACC_SECRET_STORE=file` | `file` | Storage contract; `secure-keys.json` at mode 0o600 holding the secret in plaintext; one notice on stderr and nothing but the result on stdout; a value other than `file` is refused |

The storage contract is the same on every backend: a value reads back byte-exact (base64, a leading dash, an embedded newline, a trailing newline with CRLF and outer spaces, quotes, `$` and backticks, unicode, a value of only hex digits, 4 KB, 3 KB of unicode lines); a second set overwrites; delete then get returns null; a missing key returns null; two keys do not collide. The CLI itself only ever stores base64 text.

The `storageKeyId` is generated by the server during setup (e.g., `rdc:org_abc:team_xyz:config_123`) and stored in the token file. The token file becomes a **pointer** to the secret, not the secret itself.

### What Lives Where

| Secret | Location | Protection |
|--------|----------|------------|
| Passkey private key | Passkey provider (YubiKey, iCloud Keychain, 1Password) | Biometric/PIN, synced across devices |
| `passkey_secret` | OS-native secure storage (indexed by `storageKeyId`) | Kernel keyring / Keychain / DPAPI |
| `storageKeyId` | Token file + server DB | Reference only — not a secret |
| `user_x25519_private` | Nowhere — derived on the fly from passkey PRF | Requires passkey + biometric |
| `user_x25519_public` | Server DB (plaintext) | Public key — safe to store |
| `server_secret` | Server DB | Encrypted with org passphrase |
| Org passphrase | Server DB | Encrypted with rotating token |
| CEK | Nowhere — unwrapped on the fly | Wrapped per-user in server DB |
| `wrappedCEK` (per user) | Server DB | `encrypt(HKDF(passkey_secret + server_secret), CEK)` |
| `sdkMaster` | Server DB (per org) | Never transmitted — used only for derivation on server |
| `sdk_derived` | Ephemeral — computed per request | `HKDF(sdkMaster, sdkEpoch)` — time-windowed, sent with every session, pull and version response |
| Config values | Server DB | Triple encrypted: `orgEnc(clientEnc_CEK(serverKeyEnc_SDK(values)))` |
| Rotating token | CLI token file (0o600) | Hashed in server DB, single-use, IP-bound |

### Encryption Layers

Config values have three independent encryption layers:

```
Layer 1 (Inner — SDK):       CLI encrypts plaintext with time-windowed sdk_derived
Layer 2 (Middle — CEK):      CLI encrypts SDK-encrypted values with client-controlled CEK
Layer 3 (Outer — Org Pass):  Server encrypts the already-encrypted blobs before storing

At rest in DB:  orgEnc(clientEnc_CEK(serverKeyEnc_SDK(ssh_keys)))
                orgEnc(clientEnc_CEK(serverKeyEnc_SDK(machines)))
                orgEnc(clientEnc_CEK(serverKeyEnc_SDK(repositories)))
```

### The layer-3 server key

The org passphrase that layer 3 encrypts under is itself stored server-recoverable, in `config_stores.server_recoverable_org_passphrase`, sealed under a server key that never enters the database.

- **The key.** Each account Worker holds its own Worker secret, `ACCOUNT_CONFIG_SERVER_KEY`. Every channel and region (stable and edge in eu, us and asia, plus bench) has a separate key, and none is shared.
- **The seal.** AES-256-GCM under `HKDF-SHA256(key, salt "rediacc-config-server-v1", info "server-encryption")`, imported non-extractable, with AAD `csk1|<storeId>`. The stored form is `csk1.<kid>.<base64(iv || ct)>`, where `kid` is the first 8 hex characters of `HMAC-SHA256(key, "kid")`. The AAD binds a row to its store, so a row copied onto another store does not open; the kid names the sealing key without revealing it.
- **No fallback.** A Worker without `ACCOUNT_CONFIG_SERVER_KEY` refuses every layer-3 operation with `ConfigServerKeyMissingError` (HTTP 503). A row in any other form, including the untagged base64 rows written before `csk1`, is refused with `ConfigServerKeyMismatchError` and never opened, and so is a `csk1` row whose kid or tag does not verify. The only built-in key is a constant that `resolveConfigServerKey` returns under `TEST_MODE`, which the Cloudflare entry pins off; `check:ci-config-server-key-constant` confines that constant to `private/account/src/services/config-server-key.ts` behind the `TEST_MODE` guard.

Every account database was rewrapped from the untagged form to `csk1` before the untagged opener was deleted (`agent/plans/PLAN-config-server-key.md`, K4 and K6).

The SDK layer uses **time-windowed derived keys**. The master SDK never leaves the server — the client only receives a derived key valid for a specific time window (default: 5 minutes). Each config entry stores the `sdkEpoch` it was encrypted with, so the server can re-derive the correct key on pull.

```
sdk_derived = HKDF(sdkMaster, sdkEpoch)
sdkEpoch = floor(push_timestamp / windowSeconds)

Example (window = 300s / 5 min):
  Push at 15:02 → epoch = floor(unix_ts / 300) = 5913166
  sdk_derived = HKDF(master, "5913166") → "x7y8z9..."

  Pull at 18:30 (different window, hours later):
  Server reads sdkEpoch = 5913166 from stored config
  Re-derives: HKDF(master, "5913166") → "x7y8z9..." (same key)
  Client decrypts successfully
```

**Security properties of each layer:**
- Compromised server code → sees `clientEnc_CEK(serverKeyEnc_SDK(values))` → has `sdkMaster` but CEK blocks access to the SDK layer
- Compromised DB → sees `orgEnc(clientEnc_CEK(serverKeyEnc_SDK(values)))` with `sdkMaster` in the clear → the org passphrase needs the Worker's `ACCOUNT_CONFIG_SERVER_KEY`, which is not in the database, and the CEK layer needs a slot secret
- Compromised CEK alone → can remove CEK layer → `serverKeyEnc_SDK(values)` → needs `sdk_derived` from server → server rejects revoked members
- Captured `sdk_derived` → only decrypts configs from that specific time window — future windows use different derived keys
- Compromised passkey alone → no `server_secret` → can't derive CEK
- Compromised token alone → no `passkey_secret` → can't derive CEK
- **Revoked member with CEK** → can't get `sdk_derived` (server rejects) → can't decrypt inner layer
- **Revoked member with CEK + old `sdk_derived`** → only decrypts configs from windows they participated in — not future configs

## Storage Architecture: D1 + R2

Metadata lives in D1 (lightweight, queryable for conflict detection and listing). Encrypted config blobs live in R2 (no size limits, up to 5 TB per object). This avoids D1's 100 KB SQL statement limit for large configs.

### R2 Bucket Structure

One bucket per deployment and region (`configs-{eu,us,asia}`, shared by every channel), keyed by store, team and config:

```
  s/{storeId}/{teamId | _default}/{configId}/
    v/42-<uuid>.enc                ← current: orgEnc(clientEnc_CEK(sdk_derived(document)))
    v/41-<uuid>.enc                ← archived versions (newest 50 kept)
    v/40-<uuid>.enc
```

Every push writes a key of its own, so a push never overwrites a blob a row points at. The current row and each archive row name their blob key in D1, and every read uses the key the row recorded rather than rebuilding it.

The store id leads because `configId` is unique per store only, and the CLI reuses a local config's own UUID as its `configId`, so two stores can hold the same one. Every prefix delete is checked against the deleting store's own `s/{storeId}/` (`private/account/src/services/config-blob-keys.ts`), and the object-store implementations refuse any `deletePrefix` outside `s/<id>/`, which also keeps the invoice objects sharing the bucket out of reach. `private/account/scripts/migrate-config-blob-keys.ts` moves the keys written under the earlier unscoped layout: a dry run by default, `--apply` copies each object to its store-scoped key and switches the row's `r2Key` (reads use the stored key, so a worker on either layout keeps serving), and `--delete-old`, after a clean pass, deletes an old object only when its copy is identical in size and etag, plus any old-shaped object no row in any store references. A delete never removes an unscoped key from `deleteConfig` or `deleteStore`: such a key can be shared by two stores, so the migration's reference check owns it. Both `--apply` and `--delete-old` run only once the environment's worker writes the store-scoped layout: an older worker keeps writing unscoped keys, so `--apply` would leave new ones behind and `--delete-old` could delete a blob whose row the older worker writes a moment later.

### Plaintext envelope (D1 `envelope_json`)

```json
{
  "envelopeVersion": 3,
  "id": "config-id",
  "version": 42,
  "teamId": "team-uuid",
  "sdkEpoch": 5913166,
  "lastModified": "2026-03-19T20:00:00Z",
  "commitments": { "alg": "HMAC-SHA256", "fckSalt": "...", "fields": { "<blinded key>": { "hmac": "...", "kind": "string" } } }
}
```

There is no blob HMAC in v3; the `hmac` column is written as null.

### R2 blob (encrypted document)

```
orgEnc(clientEnc_CEK(serverKeyEnc_SDK({
  "machines": { ... },
  "repositories": { ... },
  "storages": { ... },
  "ssh": { ... }
})))
```

The whole synced document (every key except the device-local pointers, see [What syncs](#what-syncs)) is encrypted together as a single blob. The server decrypts the outer `orgEnc` layer on pull and returns the still-encrypted inner blob to the CLI.

### D1 Metadata (pointers + access control)

D1 stores only lightweight metadata — no encrypted blobs:

```json
{
  "configId": "uuid-v4",
  "version": 42,
  "teamId": "team-uuid",
  "sdkEpoch": 5913166,
  "r2Key": "s/store-uuid/team-uuid/550e8400-.../v/42-<uuid>.enc",
  "hmac": null,
  "signature": null,
  "lastModified": "2026-03-19T20:00:00Z"
}
```

**D1 handles** (without touching encrypted data):
- Version conflict detection (`version` field)
- Config identity verification (`configId`)
- Team/org access control (`teamId`, `orgId`), per [Team scoping](#team-scoping)
- Listing configs with metadata
- R2 key lookup for blob retrieval

**R2 handles**:
- Encrypted blob storage (no size limits)
- Version history (one object per version)
- Efficient retrieval (single GET per pull)

**Server can** (without decrypting):
- Check version for conflict detection (`push v42` vs stored `v43` → reject)
- Verify config identity via `id`
- Enforce team/org access control on every request ([Team scoping](#team-scoping))
- List configs with metadata

**Server cannot see**:
- Machine IPs, ports, SSH known hosts
- SSH private keys
- Repository credentials
- Storage/S3 credentials
- Network topology

## Flows

### First-Time Setup (Once Per Org)

#### Server relay (CLI and browser on any machines)

The CLI never talks to the browser. The account server relays one sealed blob between them, and an ephemeral X25519 key pair means it cannot read it. This is the only transport: the CLI works the same on a server with no browser, and in WSL with the browser on Windows.

The CLI must be signed in (`rdc subscription login`), because the server binds the request to that user.

```
CLI                           Account server                 Browser (any machine)
 │                              │                              │
 ├─ Ephemeral X25519 key pair   │                              │
 │  nonce N, poll secret S      │                              │
 │                              │                              │
 ├─ POST /device-codes ────────►│  row bound to the CLI's user │
 │  purpose=config-handoff      │  stores H(key), H(S)         │
 │  keyHash, pollVerifier,      │  and H(N)                    │
 │  nonceHash = H(N)            │                              │
 │◄──────── device code D ──────┤                              │
 │                              │                              │
 ├─ Print link + pairing code P │                              │
 │  <portal>/config-remote      │                              │
 │   #code=D&key=...&nonce=N    │   (the fragment itself is    │
 │  P = first 60 bits of        │    never sent; the server    │
 │      SHA-256(key)            │    holds only H(N))          │
 │                              │                              │
 ├─ POST /device-codes/D/claim ►│  the CLI polls with S        │
 │                              │                              │
 │                              │◄─ GET .../handoff-request ───┤
 │                              │   {keyHash, nonceHash,       │
 │                              │    boundToYou}               │
 │                              │                              │
 │                              │  Page checks: pending, bound │
 │                              │  to this session's user,     │
 │                              │  H(key in link) == keyHash   │
 │                              │  H(N in link) == nonceHash   │
 │                              │                              │
 │                              │  User types P from the       │
 │                              │  terminal; the page compares │
 │                              │  it with code(H(key in link))│
 │                              │                              │
 │                              │  Passkey / recovery unlock:  │
 │                              │  PRF derives passkey_secret, │
 │                              │  user_x25519 key pair; the   │
 │                              │  CEK is created or unwrapped │
 │                              │                              │
 │                              │  blob = X25519_encrypt(key,  │
 │                              │   passkey_secret + token     │
 │                              │   + storageKeyId + N)        │
 │                              │                              │
 │                              │◄─ POST .../config-handoff ───┤
 │                              │   {blob, keyHash} + 2FA      │
 │                              │   one conditional UPDATE:    │
 │                              │   same user, same keyHash,   │
 │                              │   pending, not expired       │
 │                              │                              │
 │◄─ claim: DELETE RETURNING ───┤  exactly one caller gets it  │
 │                              │                              │
 ├─ Decrypt with handoff_priv   │                              │
 ├─ Require handoffNonce == N   │                              │
 ├─ Discard handoff_priv        │                              │
 ├─ Store passkey_secret in native secure storage by storageKeyId
 ├─ Store storageKeyId + serverToken + wrappedCEK in the token file
 │                              │                              │
 ▼ Done. The server never saw passkey_secret. No secrets on disk.
Ctrl+C: DELETE /device-codes/D {S}, best effort.
```

What each value is for:

| Value | Travels in | Defends against |
|---|---|---|
| Link fragment (`code`, `key`, `nonce`) | the URL fragment only, so never in server logs or Referer | a third party who learns the code from a log or history and forges a handoff |
| `keyHash` stored at creation | server row | a link tamperer who swaps only `key`: the server refuses a blob sealed to any other key |
| Bound user | server row | another account completing the request |
| Pairing code P, typed by the user | terminal to keyboard | a swapped whole link: P derives from the CLI's key, so an attacker's key never matches |
| Nonce N, sealed inside the blob | fragment and sealed plaintext only | a forged blob written by a relay or database insider |
| `nonceHash` = SHA-256(N) stored at creation | server row, returned by `GET /device-codes/D/handoff-request` | a link whose nonce was altered by a party other than the server: the page refuses it before any unlock, instead of the CLI refusing the finished handoff. The hash comes from the same response a rogue server can rewrite, so it does not defend against the server (the sealed nonce N, checked by the CLI, does) |
| Poll secret S | CLI to server, never in the link | a third party racing the claim to consume the blob |

The request lives for 10 minutes (`DEVICE_CODE_TTL_MS`). The blob is deleted on the first successful claim, so it rests on the server for at most that long. A user holds at most 5 pending requests.

**Security note**: The page reads the key from the fragment, but `keyHash`, `nonceHash` and `boundToYou` come from the handoff-request response, which a rogue server controls and can rewrite. Only the pairing code P does not rest on a server answer: the user types it from the terminal and the page compares it with the code derived from the key in the link, so a swapped link or key is caught there. The page must still be served as a static page with Content Security Policy (CSP) and Subresource Integrity (SRI) to prevent script injection. The fingerprint and the pairing code defend against link tampering and relay-side swaps, not against a server that ships modified page code: the JavaScript it serves can read the fragment, skip the pairing check and exfiltrate the unlocked secret. Zero-knowledge here rests on trusting the served page, as it does for every portal page that handles the CEK.

### Adding a Team Member

Adding a member is an elevated operation requiring 2FA. The CEK is distributed via X25519 key exchange between the admin's browser and the new member — the server never sees the CEK.

```
Admin Browser                  Server                    New Member Browser
 │                              │                              │
 │                              │  New member registers        │
 │                              │◄─ passkey + PRF ─────────────┤
 │                              │                              │
 │                              │  Server stores               │
 │                              │  new member's                │
 │                              │  user_x25519_public          │
 │                              │                              │
 │  Admin initiates             │                              │
 │  "add member" (elevated)     │                              │
 │                              │                              │
 ├─ Admin passkey auth ────────►│                              │
 │  PRF → passkey_secret        │                              │
 │                              │                              │
 │◄─ server_secret +            │                              │
 │   admin's wrappedCEK +       │                              │
 │   new member's               │                              │
 │   user_x25519_public ────────┤                              │
 │                              │                              │
 │  Admin browser:              │                              │
 │  1. Derive wrapping_key      │                              │
 │  2. Unwrap CEK               │                              │
 │  3. Encrypt CEK with         │                              │
 │     member's x25519_public   │                              │
 │                              │                              │
 ├─ encrypted CEK handoff ─────►│                              │
 │   (opaque to server)         │  Server stores pending       │
 │                              │  handoff blob                │
 │                              │                              │
 │                              │  New member accepts          │
 │                              │  invitation (elevated)       │
 │                              │                              │
 │                              │◄─ Passkey auth ──────────────┤
 │                              │                              │
 │                              ├─ Pending handoff blob ──────►│
 │                              │  + server_secret             │
 │                              │                              │
 │                              │  New member browser:         │
 │                              │  1. Derive x25519_private    │
 │                              │     from passkey PRF         │
 │                              │  2. Decrypt CEK from         │
 │                              │     handoff blob             │
 │                              │  3. Derive wrapping_key      │
 │                              │  4. Wrap CEK →               │
 │                              │     wrappedCEK_member        │
 │                              │                              │
 │                              │◄─ wrappedCEK_member ─────────┤
 │                              │   (server stores it)         │
 │                              │                              │
 │                              │  Delete pending handoff      │
 │                              │                              │
 ▼                              ▼  Done. Server never saw CEK. ▼
```

### Removing a Team Member

```
Admin triggers "remove member" (elevated + 2FA)
  → Server deletes member's wrappedCEK
  → Server revokes member's rotating tokens
  → Member can no longer get server_secret → can't derive wrapping key → can't unwrap CEK
```

Note: The removed member may have local copies of previously-pulled configs. This is inherent to any system that gives users access to data. Token revocation prevents future access.

### Push Config

A push is **2 requests** under one token lease: `/session` for the current epoch's key, then the PUT, which sends the token `/session` rotated to.

```
CLI                                          Server
 │                                             │
 ├─ POST /configs/session { serverToken } ────►│
 │                                             ├─ Validate token, check active membership
 │                                             ├─ Derive: sdk_derived = HKDF(sdkMaster,
 │                                             │    floor(now / windowSeconds))
 │◄──── { newServerToken, server_secret,       ┤
 │        sdk_derived, sdkEpoch }              │
 │                                             │
 ├─ Read slot secret from native storage       │
 ├─ Derive wrapping_key = HKDF(                │
 │    slot_secret + server_secret)             │
 ├─ Unwrap CEK from wrappedCEK                 │
 │                                             │
 ├─ Commit fields (blinded keys, fresh salt),  │
 │  tombstone every committed path dropped     │
 ├─ Encrypt: plaintext → sdk_derived → CEK,    │
 │  both layers under the envelope v3 AAD      │
 │                                             │
 ├─ PUT /configs/:id { newServerToken, ───────►│
 │    version, encryptedBlob, sdkEpoch,        │
 │    envelope }                               │
 │                                             ├─ Validate token, verify IP binding
 │                                             ├─ Refuse envelope != v3, envelope/body
 │                                             │    mismatch, epoch outside ±1 window
 │                                             ├─ Check version > stored
 │                                             ├─ Check every stored key is kept or
 │                                             │    tombstoned with the stored commitment
 │                                             ├─ Encrypt with org passphrase (Layer 3),
 │                                             │    write a new blob key
 │                                             ├─ Compare-and-swap the row on the
 │                                             │    version read; archive the old one
 │◄──── { newServerToken, version } ───────────┤
 │                                             │
 ├─ Record high-water mark in token file       │
 ▼ Done                                        │
```

### Pull Config

A pull is **1 request**: the response carries `server_secret` and the key of the epoch the config was pushed in.

```
CLI                                          Server
 │                                             │
 ├─ GET /configs/:id { serverToken } ─────────►│
 │                                             ├─ Validate token, verify IP binding
 │                                             ├─ Check active membership
 │                                             ├─ Decrypt org passphrase with token
 │                                             ├─ Decrypt Layer 3 (org passphrase)
 │                                             ├─ Derive: sdk_derived = HKDF(sdkMaster,
 │                                             │    sdkEpoch)  ← epoch from push time
 │                                             ├─ Generate new rotating token
 │◄──── { newServerToken, server_secret,       ┤
 │        sdk_derived, configData, envelope }  │
 │        (E2E tunnel)                         │
 │                                             │
 ├─ Derive wrapping_key, unwrap CEK            │
 ├─ Rebuild the AAD from the local `remote`    │
 │  pointer; decrypt CEK layer → SDK layer     │
 │  (a blob sealed for anything else fails)    │
 ├─ Refuse version < high-water mark           │
 ├─ Save to the encrypted local cache          │
 ├─ Update token file (token, high-water)      │
 ▼ Done                                        │
```

### Version Conflict Resolution

Server handles conflicts using plaintext envelope fields — no decryption needed:

```
CLI pushes version 42:
  Server stored version is 41 → 42 > 41 → Accept, store new version
  Server stored version is 43 → 42 < 43 → Reject: "Version conflict, pull first"
  Server stored id differs    → Reject: "Config identity mismatch"
```

The check and the write are one compare-and-swap (`UPDATE ... WHERE id = ? AND version = ?`), so two pushes racing from the same base cannot both land; the loser gets the conflict, and the CLI replays its edit on the fresh copy. `rdc config remote restore <version>` goes through the same path: it republishes an old version's content as a new version, never as a lower one.

## Token Rotation

Tokens are single-use. Each API call returns a new token:

```
Request 1: serverToken_1 → server validates → returns serverToken_2
Request 2: serverToken_2 → server validates → returns serverToken_3
...
```

Each token:
- Is a fresh random value
- Stored as a **hash** in the DB (not plaintext)
- Encrypts the org passphrase (so it can decrypt on next use)
- Has a grace window (3 uses) for concurrent/retry scenarios
- Expires 7 days after the request that minted it; the CLI then renews it through its login token (`POST /configs/device-token/refresh`), and the same renewal covers a token that ran out of uses or is bound to an address the machine left
- **Bound to the client IP on first use** — requests from a different IP are rejected and trigger an alert

**Stolen token analysis:**
- Before rotation: attacker must use from same IP as legitimate user (IP binding), gets at most one use
- After rotation: attacker's token is rejected, can't derive any keys
- Different IP: immediately rejected, user alerted

## Authentication Requirements

### Mandatory 2FA

Config storage requires 2FA to be enabled. No 2FA = no config sync.

**Operations requiring 2FA + elevated session:**
- First-time config store setup
- Adding/removing team members
- Key rotation (CEK re-generation)
- Config store deletion

**Operations requiring valid rotating token only:**
- Push/pull configs (frequent, must be frictionless)

### Passkey with PRF

Passkeys provide:
- Biometric authentication (no password to type)
- PRF-derived `passkey_secret` for split-key CEK
- PRF-derived `user_x25519_private` for secure CEK distribution between members
- Phishing resistance (domain-bound credentials)
- Cross-device sync via passkey providers (iCloud Keychain, 1Password, etc.)

A passkey slot needs an authenticator that supports the PRF extension: a FIDO2 security key (e.g. YubiKey), iCloud Keychain, Google Password Manager, 1Password, or Dashlane. A desktop without a local PRF authenticator reaches a phone over a QR code (WebAuthn hybrid); the slot records the credential and transport it was enrolled with, and a PRF result that fails to unwrap prompts re-enrollment. Bitwarden (outside Chromium extensions) does not support PRF. There is no password slot: the other unlock method is the recovery kit, which every member holds.

### Recovery kit and safety net

Every enrollment generates a recovery code (`RC1-`, 160 random bits) in the client and blocks until the kit is saved, with a save check on the last 4 characters or a QR scan. There is no decline path and no organization switch. The server refuses a slot deletion, member removal or member self-leave that would leave the store with fewer than two key holders and no recovery slot (`CONFIG_SAFETY_NET`). A key holder is a distinct user with a passkey or recovery slot at the current `cekGeneration`; machine secrets and agent grants do not count. Headless machines enroll with a generated machine secret (`RM1-`, 160 random bits), held outside the slot table.

### Recovery-code unlock alert

A recovery-code unlock does not spend the code: the member keeps it or replaces it (operator ask 2026-11-29, which replaced the forced replacement of decision D39). When `POST /configs/bootstrap-session` hands out a member's recovery slot material, the server writes one `config_recovery_uses` row (migration 0124) and every member of the store gets a `config_recovery_unlock` notice and a mandatory security mail naming who and when, once per use. A fetch within 15 minutes (`RECOVERY_RETRY_WINDOW_MS`) of an unconfirmed use, a mistyped code retried, continues that use and alerts nobody again. The portal then posts `POST /configs/recovery-unlock` after the unwrap succeeds, which stamps `confirmed_at` and adds `confirmedAt` to the same notices; without that answer the portal refuses the unlock (`recovery-unconfirmed`). A dialog then offers two explicit choices, and the unlocking surface waits for the answer, so a caller that hands the slot on (a CLI handoff, a rotation rewrap) continues under the slot the member ends up holding. "Replace the code" shows a new recovery kit and writes the new slot (`PUT /configs/slots/recovery`), which replaces the old one and marks every undecided use `replaced`. "Keep this code" posts `POST /configs/recovery-keep`, which marks the use `kept` and leaves the slot as it is. Escape and a click outside choose nothing. A member with no passkey slot can enroll one inside the same dialog either way, with the key already in hand. The dialog and the key slots page show the store's use log (`GET /configs/recovery-uses`, any member of the store): each member's count and last use, then the latest 20 uses, newest first, with the choice made after each. Rows live 365 days and the nightly retention sweep deletes them after. `rdc subscription notices` prints the actor's copy with the portal URL, since a new slot is written by a 2FA, elevated portal session.

The limits are these. The use row is the server's own observation of the material leaving, so no client can skip the alert, but it also fires on a mistyped code, since the server cannot tell a failed unwrap from a good one. A modified client can withhold the confirmation; the use then reads "not confirmed" and the notice still names the fetch. A kept code stays as strong as before, and the use log is the record that it was used and by whom. A client that kept the recovery slot's wrapped CEK and `serverSecret` from an earlier fetch can unwrap again offline with the code and the server sees nothing; only a CEK rotation ends that. Mail delivery is best effort per member and is not retried; the notice row and the use row are the durable record.

### Portal unlock session

The portal holds the unlocked CEK in memory only, and one unlock serves every open portal tab of the same origin (operator ruling 2026-11-30).
A SharedWorker custodian (`web/src/lib/config-session/hub-core.ts`, run by `config-session.worker.ts`) keeps the CEK as a CryptoKey per scope `<userId>:<storeId>`, so another member or store never receives it.

- **Join.** A tab that opens, or reloads, joins its scope; if the scope is unlocked the custodian posts the CryptoKey over the tab's same-origin MessagePort and the tab is ready with no prompt.
The joining tab mints a config token chain of its own with `POST /configs/session-token` (session, 2FA, store access, a slot the store admits), which hands out no slot material and so records no recovery use.
- **Lock.** A lock in any tab locks every tab of the scope. Signing out locks the scope, and a completed CEK rotation locks it because the old key no longer opens the re-encrypted configs.
- **Idle.** The custodian runs one idle timer per scope; pointer, key, wheel and touch activity in any tab resets it (throttled to one report per 5 seconds), and its expiry locks every tab.
- **Last tab.** When no tab of the scope is left, the key is kept for a 10 second grace so a reload of the only tab stays unlocked, then dropped.
The worker is created with `extendedLifetime`, which keeps a Chromium SharedWorker alive across the unload of its last document; a browser without it ends the worker with the last tab, so there a reload of the only tab asks again.
A tab that vanished without saying so is reaped after 150 seconds of silence; open tabs ping every 15 seconds.
- **Nothing persists.** No storage API holds the CEK or a key that unwraps it. A SharedWorker is same-origin only.
- **Fallback.** Where SharedWorker does not exist (Safari on iOS) the same custodian runs inside each tab: every tab and every reload unlocks on its own, and the unlock panel says so.
- **Pages with their own ceremony.** The key-slot, member, machine-secret, agent-grant and CLI-handoff pages need slot material for their ceremonies, so they still run `unlockCek` when the portal is locked; the result feeds the shared unlock (`hooks/useSharedUnlockBridge.ts`).
While the portal is unlocked those pages borrow the shared CEK and read `serverSecret` from `GET /configs/store-secret`, so they ask for nothing.
- **Idle policy.** A member chooses 5 minutes to 4 hours (default 30); an owner or admin sets the organization maximum (`config_stores.max_idle_lock_minutes`, migration 0131, default 240), and a member's choice above it is kept but clamped.
`GET /configs/session-policy` reports the maximum, the member's choice and the effective value; `PATCH /configs/session-policy` (owner or admin, 2FA, elevated) sets the maximum and `PATCH /configs/session-policy/me` the choice. The portal enforces the effective value, since the server never holds the CEK.
- **Executor grant.** The idle choice does not change the executor's CEK grant. The executor keeps its own 30 minute sliding TTL (`DEFAULT_TTL_MS` in `packages/cli/src/services/serve/sessions.ts`, `EXECUTOR_GRANT_TTL_MS` in the account server), set where the executor holds the key and independent of any browser policy.
A 4 hour browser choice must not stretch the executor's custody.
Each tab grants its own executor session lazily, on its first proxied command, so after a reload the reloaded tab re-grants on its next command. A lock forgets the tab's executor session id; the executor drops the key at its own TTL.

## Recovery

| Scenario | Recovery Path |
|----------|---------------|
| Lost device, passkey synced (iCloud Keychain/1Password) | New device → passkey provider syncs passkey → PRF derives same `passkey_secret` and `x25519` key pair → unwrap CEK → done |
| Team member loses passkey | Another admin re-does the "add member" flow: unwraps CEK in their browser, encrypts with new member's new X25519 public key, new member accepts and wraps CEK |
| Member loses passkey, holds the kit | Unlock with the recovery code from the kit, then enroll a new passkey |
| Member loses passkey and kit | An owner or admin re-adds the member through the member handoff |
| Last key holder loses passkey and kit | Unrecoverable by design; the key-slot page advises a second key holder |
| Server DB lost | Restore from backup. Without backup, `server_secret` is gone → CEK unrecoverable |

**Recommendation**: Require at least 2 team admins for config storage. This provides built-in key recovery — if one admin loses their passkey, the other can re-distribute the CEK.

## Security Properties

| Property | How It's Achieved |
|----------|-------------------|
| Confidential against storage compromise and a passive operator | Client-side encryption with the CEK; the server never holds the CEK or a slot secret (full claim and limits: [Security model](#security-model)) |
| Not confidential against malicious portal code | The server serves the portal JavaScript that unwraps the CEK; a modified bundle can read it |
| Member addition and CLI setup | CEK and slot secret handed off under X25519 between devices; the server relays opaque blobs |
| Data at rest encrypted | Triple encryption: `orgEnc(clientEnc_CEK(serverKeyEnc_SDK(values)))`; only the CEK layer is out of the server's reach |
| Revocation | Removing a member deletes their slots and config tokens, so the next request is refused; content already pulled stays on their device |
| Encryption key not stored anywhere | CEK unwrapped on the fly from `wrappedCEK` using split-key derived wrapping key |
| Stolen token → limited damage | Rotating tokens (3 uses), 7-day lifetime, IP-bound on first use |
| Stolen passkey alone → no access | Need `server_secret` too (split-key) |
| Stolen DB → no access | CEK wrapped per slot; every slot secret is high-entropy, so a stolen DB offers nothing to guess |
| Binding and tamper detection | Envelope v3: both client layers authenticate (store, config, team, version, epoch, commitments digest) as AES-GCM AAD |
| Rollback | CLI refuses a version below its high-water mark; a device that never saw a newer version is not protected |
| Metadata | Commitment keys blinded per config; the server still sees ids, versions, epochs, sizes, field counts and value kinds |
| Deletion | A committed path is removed only against a tombstone equal to the stored commitment |
| Phishing resistance | Passkeys are domain-bound |
| Audit trail | Operations logged in event_log, including `config.version.read` and `config.version.restore` |
| IP binding | Rotating tokens bound to client IP on first use — different IP rejected |

## Hosting Compatibility

The account server runs on both Cloudflare Workers (D1 + R2) and Node.js standalone (BetterSQLite3 + local filesystem). Both use Hono as the HTTP framework and Web Crypto API for cryptography.

| Concern | Cloudflare Workers | Node.js Standalone |
|---------|-------------------|-------------------|
| Metadata DB | D1 (serverless SQLite) | BetterSQLite3 (local file) |
| Blob storage | R2 (S3-compatible, 5 TB per object) | RustFS (S3-compatible, self-hosted) |
| Transactions | `batch()` only (no BEGIN TRANSACTION) | Full transaction support |
| Crypto API | Web Crypto (native) — AES-GCM, HKDF, Ed25519, X25519 all supported | Web Crypto (via `crypto.subtle`) |
| Token rotation atomicity | Two-phase write: create new alongside old, then delete old | Single transaction |

**D1 limits verified against design:**
- Max SQL statement: 100 KB → no concern (encrypted blobs in R2, D1 only stores metadata)
- Max DB size: 10 GB → sufficient for metadata (version retention policy for old versions)
- Single-threaded queries → acceptable for config sync (infrequent operations)

**R2 limits:**
- Max object size: 5 TB → more than sufficient
- No per-bucket object count limit → version history is fine

For D1's `batch()` limitation on token rotation: write new token + new wrapped passphrase first, then delete old. If anything fails mid-way, old token still works. Stale tokens cleaned up periodically.

## Database Schema (Account Server)

New tables in `private/account/drizzle/`. Column names below are camelCase for reading; the deployed D1 columns are snake_case (`serverSecret` is `config_stores.server_secret`, in `drizzle/0012_config_storage.sql`).

```sql
-- Per-org config encryption setup
CREATE TABLE config_stores (
  id TEXT PRIMARY KEY,
  orgId TEXT NOT NULL REFERENCES organizations(id),
  serverSecret TEXT NOT NULL,          -- random_256_bit, plain base64, served to every member
  sdkMaster TEXT NOT NULL,             -- Master SDK (never transmitted, used for HKDF derivation only)
  sdkWindowSeconds INTEGER NOT NULL DEFAULT 300, -- time window for key derivation (5 min default)
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);

-- Per-user identity keys and storage references
CREATE TABLE config_user_identities (
  id TEXT PRIMARY KEY,
  configStoreId TEXT NOT NULL REFERENCES config_stores(id),
  userId TEXT NOT NULL REFERENCES users(id),
  x25519PublicKey TEXT NOT NULL,        -- derived from passkey PRF, stored plaintext (public key)
  storageKeyId TEXT NOT NULL,           -- unique ID for client-side native secure storage lookup
  createdAt INTEGER NOT NULL,
  UNIQUE(configStoreId, userId)
);

-- Per-user wrapped CEK (one row per user per config store)
CREATE TABLE config_user_keys (
  id TEXT PRIMARY KEY,
  configStoreId TEXT NOT NULL REFERENCES config_stores(id),
  userId TEXT NOT NULL REFERENCES users(id),
  wrappedCEK TEXT NOT NULL,            -- encrypt(HKDF(passkey_secret + server_secret), CEK)
  createdAt INTEGER NOT NULL,
  UNIQUE(configStoreId, userId)
);

-- Pending CEK handoffs for new members (admin encrypts CEK for new member's x25519 public key)
CREATE TABLE config_cek_handoffs (
  id TEXT PRIMARY KEY,
  configStoreId TEXT NOT NULL REFERENCES config_stores(id),
  targetUserId TEXT NOT NULL REFERENCES users(id),
  encryptedCEK TEXT NOT NULL,          -- X25519_encrypt(member_x25519_public, CEK) — opaque to server
  createdByUserId TEXT NOT NULL REFERENCES users(id),
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,          -- handoffs expire if not accepted
  UNIQUE(configStoreId, targetUserId)
);

-- Stored configs (D1 metadata only — encrypted blobs in R2)
CREATE TABLE config_entries (
  id TEXT PRIMARY KEY,
  configStoreId TEXT NOT NULL REFERENCES config_stores(id),
  teamId TEXT REFERENCES teams(id),    -- team-scoped config
  configId TEXT NOT NULL,              -- the config's own UUID (plaintext)
  version INTEGER NOT NULL,            -- plaintext for conflict detection
  lastModified INTEGER NOT NULL,

  r2Key TEXT NOT NULL,                 -- R2 object key: "s/{storeId}/{teamId}/{configId}/v/{version}-{uuid}.enc"
  sdkEpoch INTEGER NOT NULL,           -- floor(push_time / windowSeconds) — for SDK re-derivation on pull
  hmac TEXT,                           -- envelope v2 blob HMAC; null for every v3 write
  signature TEXT,                      -- unused, always null

  UNIQUE(configStoreId, teamId, configId)
);

-- Version history (D1 metadata; each row takes over the key its version was written under)
CREATE TABLE config_versions (
  id TEXT PRIMARY KEY,
  configEntryId TEXT NOT NULL REFERENCES config_entries(id),
  version INTEGER NOT NULL,
  r2Key TEXT NOT NULL,                  -- R2 object key: "s/{storeId}/{teamId}/{configId}/v/{version}-{uuid}.enc"
  sdkEpoch INTEGER NOT NULL,            -- epoch at time of this version's push
  createdAt INTEGER NOT NULL,
  createdByUserId TEXT REFERENCES users(id)
);

-- Rotating tokens for config operations
CREATE TABLE config_tokens (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id),
  configStoreId TEXT NOT NULL REFERENCES config_stores(id),
  tokenHash TEXT NOT NULL UNIQUE,       -- SHA-256 hash (never store plaintext)
  encryptedOrgPassphrase TEXT NOT NULL, -- encrypt(token, orgPassphrase)
  boundIp TEXT,                         -- IP bound on first use, enforced on subsequent uses
  usageCount INTEGER DEFAULT 0,         -- max 3 uses for concurrency
  expiresAt INTEGER NOT NULL,           -- 7 days from the request that minted it
  createdAt INTEGER NOT NULL
);
```

## API Endpoints (Account Server)

New routes under `/account/api/v1/configs/`:

Responses only include what's needed for that operation. Crypto keys (`server_secret`, `sdk`) are only returned for encryption/decryption operations — not for listing or management calls.

Every route that names a config, and the list, passes the [Team scoping](#team-scoping) check first.

```
SETUP
  POST   /configs/setup                  Setup config store for org (elevated + 2FA)

CRYPTO OPERATIONS (return server_secret + sdk_derived + newServerToken)
  POST   /configs/session                Session: derive sdk for current epoch (first request of a push)
  GET    /configs/:id                     Pull config: derive sdk for config's stored epoch (+ configData)
  PUT    /configs/:id                     Push config: v3 only, epoch within ±1 window, compare-and-swap on version
  GET    /configs/:id/versions/:v         Read one archived version (restore reads it, then pushes it as a new version)

NON-CRYPTO OPERATIONS (return newServerToken only)
  GET    /configs                         List config entries (metadata only)
  DELETE /configs/:id                     Delete config entry + R2 blobs (elevated)
  DELETE /configs/store                   Delete entire config store for org (org owner + elevated + 2FA)
  GET    /configs/:id/versions            List version history
  POST   /configs/device-token/refresh   Mint a fresh device config token (login api token, scope config:enroll)

MEMBER MANAGEMENT (return newServerToken only)
  POST   /configs/members                 Add member: X25519 identity + encrypted CEK handoff (elevated + 2FA)
  POST   /configs/members/accept          Accept invitation: decrypt CEK handoff, store wrappedCEK (elevated)
  DELETE /configs/members/:userId         Remove member: delete wrappedCEK + revoke tokens + stop serving SDK (elevated)
  GET    /configs/members                 List members with key status
```

## Audit Logging

All config operations are logged to the existing `event_log` table with a hash chain for tamper detection. Each log entry includes a hash of itself + the previous entry's hash — any deletion or modification breaks the chain.

### Logged Events

| Event | Logged Data | Severity |
|-------|-------------|----------|
| `config.push` | userId, configId, version, IP, timestamp, teamId | info |
| `config.pull` | userId, configId, version, IP, timestamp, teamId | info |
| `config.delete` | userId, configId, IP, timestamp, teamId | warning |
| `config.version.read` | userId, configId, version, teamId | info |
| `config.version.restore` | userId, configId, fromVersion, version, teamId | warning |
| `config.store.setup` | userId, orgId, timestamp | info |
| `config.store.delete` | userId, orgId, timestamp | critical |
| `config.member.added` | targetUserId, addedByUserId, teamId, timestamp | info |
| `config.member.accepted` | userId, teamId, timestamp | info |
| `config.member.removed` | targetUserId, removedByUserId, teamId, timestamp | warning |
| `config.auth.token_rotated` | userId, IP, timestamp | debug |
| `config.auth.revoked_access` | userId, IP, timestamp, reason | warning |
| `config.auth.ip_mismatch` | userId, expectedIP, actualIP, timestamp | critical |
| `config.auth.team_forbidden` | userId, orgId, storeId, configId, teamId, scopeTeamId, action (a team check refused the request) | info |
| `config.auth.sdk_denied` | userId, IP, timestamp (revoked member tried to get sdk_derived) | critical |
| `config.hmac.failed` | userId, configId, timestamp (tamper detection triggered on pull) | critical |

### Critical Event Alerts

Events with `critical` severity trigger immediate notifications to org admins:

- **IP mismatch**: Someone used a token from an unexpected IP — possible token theft
- **SDK denied**: A revoked member attempted to access config decryption keys
- **HMAC failed**: Config integrity check failed — possible data corruption or tampering
- **Store deleted**: Entire config store was destroyed

These notifications are sent via the existing account server notification system (email).

## Config and Org Deletion

### Config Entry Deletion

Deleting a single config entry (elevated operation):

```
CLI                                          Server
 │                                             │
 ├─ DELETE /configs/:id { serverToken } ──────►│
 │                                             ├─ Validate token, verify elevated session
 │                                             ├─ Delete R2: s/{storeId}/{teamId | _default}/{configId}/ (current + versions)
 │                                             ├─ Delete D1: config_versions rows
 │                                             ├─ Delete D1: config_entries row
 │                                             ├─ Log: config.delete (warning)
 │◄──── { success, newServerToken } ───────────┤
```

All R2 objects under `s/{storeId}/{teamId | _default}/{configId}/` are removed; the prefix is checked against the deleting store's own `s/{storeId}/` first. D1 metadata is deleted. Hard delete — no soft-delete / trash bin (blobs are triple-encrypted, no recovery value without keys).

### Config Store Deletion (Org-Level)

Destroying the entire config store for an org (highly elevated — requires org owner + 2FA):

```
CLI                                          Server
 │                                             │
 ├─ DELETE /configs/store { serverToken } ────►│
 │                                             ├─ Validate token, verify org owner + elevated
 │                                             ├─ Delete R2: s/{storeId}/ (this store only)
 │                                             ├─ Delete D1: all config_versions
 │                                             ├─ Delete D1: all config_entries
 │                                             ├─ Delete D1: all config_cek_handoffs
 │                                             ├─ Delete D1: all config_user_keys
 │                                             ├─ Delete D1: all config_user_identities
 │                                             ├─ Delete D1: all config_tokens
 │                                             ├─ Delete D1: config_stores row
 │                                             ├─ sdkMaster destroyed
 │                                             ├─ serverSecret destroyed
 │                                             ├─ Log: config.store.delete (critical)
 │                                             ├─ Notify all org admins
 │◄──── { success } ──────────────────────────┤
```

After store deletion:
- All encrypted blobs are gone (R2 objects deleted)
- All key material destroyed (sdkMaster, serverSecret, all wrappedCEKs)
- All team members' local token files become invalid (tokens revoked)
- Local config files on members' machines are unaffected (they still have plaintext copies)

### Member Removal Cleanup

When a member is removed, their key material is cleaned up:

```
Server performs:
  1. Delete config_user_keys row (wrappedCEK)
  2. Delete config_user_identities row (x25519 public key)
  3. Delete any pending config_cek_handoffs for this user
  4. Revoke all config_tokens for this user
  5. Log: config.member.removed (warning)
  6. Future sdk_derived requests from this user → rejected + logged as critical
```

The next request from the removed member is refused. What they already pulled stays on their device; a CEK they kept is neutralized for later blobs only by a CEK rotation.

## CLI Integration

New store adapter in `packages/cli/src/stores/`:

```
packages/cli/src/stores/rediacc-store-adapter.ts
```

Implements the same `StoreAdapter` interface as S3, Bitwarden, Git, etc. Registered as type `"rediacc"` in the store registry.

## Access Interfaces

### Web Portal (Setup + Management)
- `/account/config-setup` — Initial store setup (passkey + PRF ceremony)
- `/account/config-storage` — Dashboard (status, activity, passkey info, the automatic lock settings)
- `/account/config-storage/members` — Member management (add via CLI, remove via portal)
- `/account/admin/config-storage` — Admin overview

### CLI (Daily Operations)
Shipped under `rdc config remote`:
- `rdc config remote enable`: link this config to the store (`--machine-secret <id>` enrolls a headless box against a machine secret minted in the portal: the secret comes from `REDIACC_MACHINE_SECRET` or stdin, the API token carries the `config:enroll` scope, and no browser is involved; without it the command opens the portal handoff). On a config that is already linked it enrolls this device again for the same store once the device can no longer open the config, and refuses while the enrollment still works. A re-enrollment replaces only the device-held credentials (slot secret, config token, wrapped CEK), keeps `storeId` and `configId`, pulls, and refreshes the cache; it never pushes or seeds. On Linux this is the path after every restart, because the kernel keyring that holds the slot secret is memory-only (see *Client-Side Secure Storage*).
- `rdc config remote disable`: disconnect and write the config back to disk. Server-only: it pulls the newest server copy first, so a disable from a stale cache cannot lose another device's writes.
- `rdc config remote disable --local`: unlink on this device without the server, for a config whose store copy is gone or whose account left the store. It writes the cached copy without its `remote` pointer, host-local sections included, after a confirmation that newer server data is not fetched (`--yes` in a run with no terminal), and removes this device's token file and slot secret. It refuses, with the file untouched, when the file holds no cached copy. `disable` and `enable` name it only from the states where the server path cannot work.
- `rdc config remote refresh`: download and decrypt the latest config
- `rdc config remote status`: show store info
- `rdc config rotate-cek`: rotate the client-controlled encryption key

Uploads are implicit: once remote is enabled, config writes are encrypted and pushed to the store, so there is no separate push command.

These require passkey_secret in OS keyring (set during web portal setup).

### API (SDK/Token Auth)
Config CRUD operations use rotating X-Config-Token header. Portal operations use session cookies (+ 2FA/elevated for mutations).

### Token File

```json
{
  "token": "rdt_xxx",
  "serverUrl": "https://www.rediacc.com",
  "subscriptionId": "sub_xxx",
  "orgId": "org_xxx",
  "teamId": "team_xxx",
  "configStore": {
    "serverToken": "rdt_config_xxx",
    "storageKeyId": "rdc:org_abc:team_xyz:config_123",
    "wrappedCEK": "base64(...)"
  }
}
```

The token file contains only **references and wrapped keys**, and no plaintext secrets. The `passkey_secret` lives in platform-native secure storage indexed by `storageKeyId`. If native secure storage is unavailable, the CLI refuses and stores nothing; with `REDIACC_SECRET_STORE=file` the secret goes to a separate `secure-keys.json` file (0o600) in its state directory, never the token file (see *Client-Side Secure Storage*).

## Config Setup Portal Security

The browser page the CLI link opens (`<portal>/config-remote`) must be a **minimal static page** with:

- **Content Security Policy (CSP)**: strict, no inline scripts, no eval
- **Subresource Integrity (SRI)**: all loaded scripts verified by hash
- **No server-side rendering**: pure static HTML/JS
- **Auditable source**: users can view-source to verify the page reads `handoff_pub` from the URL fragment (not from server API)

This prevents a rogue server from substituting the handoff public key.

## Threat Analysis

| Attack | Result |
|--------|--------|
| DB dump stolen | D1 holds `sdkMaster` and `serverSecret` in the clear. The org passphrase is sealed `csk1.<kid>.` under the Worker's own `ACCOUNT_CONFIG_SERVER_KEY`, a Worker secret that is not in D1, so a dump alone does not expose it ([The layer-3 server key](#the-layer-3-server-key)); the CEK layer still needs a slot secret. Every slot secret is high-entropy, so there is nothing to guess offline from that data |
| Server memory inspected during request | Sees `clientEnc_CEK(serverKeyEnc_SDK(values))` — has SDK but CEK blocks access |
| Removed member with CEK | Server access ends at removal (slots and config tokens deleted). A kept CEK plus a blob obtained elsewhere still needs that blob's `sdk_derived`; a CEK rotation closes the risk for later blobs |
| Removed member with CEK + captured `sdk_derived` | Only decrypts configs from that specific time window — future configs use different derived keys they never received |
| Token file stolen | Attacker gets `storageKeyId` (reference) + `serverToken` (one-use) + `wrappedCEK` — but no `passkey_secret` (in native secure storage, not in file). Can't derive CEK. |
| Token file + native storage compromised, same IP | Attacker has everything for one use (token rotates), then locked out |
| Token file + native storage compromised, different IP | Immediately rejected (IP binding), user alerted |
| Passkey compromised alone | No `server_secret` → can't derive wrapping key → can't unwrap CEK |
| Rogue server code deployed | Can strip layers 3 and 1 but not the CEK layer of CLI traffic. NOT protected: it can serve portal JavaScript that reads the CEK in the browser, withhold newer versions from a device that never saw them, and deny service |
| Server swaps or rolls back a blob | Envelope v3 AAD refuses a blob sealed for another store, config, team, version or epoch; the CLI refuses a version below its high-water mark |
| Rogue server substitutes handoff key | Browser reads key from URL param, not server API; a server that also serves modified page code can defeat this |
| E2E tunnel MITM | X25519 ECDH — requires server's private key to intercept |
| Former employee | Token revoked, wrappedCEK deleted → no `server_secret` access → can't derive CEK |
| Brute force attack | Passkey (PRF) and recovery code (160 bits) slots are not guessable; a machine secret is 160 random bits too |
| Member addition eavesdropping | CEK encrypted with new member's X25519 public key — server relays opaque blob |

## Accepted Risks

| Risk | Rationale |
|------|-----------|
| `passkey_secret` is static | Stored in native secure storage (not token file). Mitigated by rotating `serverToken` (limits damage window) and IP binding. On systems without native storage the CLI refuses; the opt-in `REDIACC_SECRET_STORE=file` keeps it in `secure-keys.json` in the state directory, protected by file permissions (0o600) only. |
| All config versions decryptable with same CEK | CEK compromise = full exposure by design. Rotate CEK if compromise suspected (re-encrypt all configs, re-distribute to members). |
| `sdkMaster` rotation requires admin participation | Server can't rotate `sdkMaster` alone — the SDK layer is inside the CEK layer. An admin must pull configs (decrypt all 3 layers), server generates new `sdkMaster`, admin re-encrypts and pushes. Only needed if `sdkMaster` itself is compromised — for removed members, simply stop serving `sdk_derived` (no rotation needed). Time-windowed derivation limits captured key exposure to specific windows. |
| The server serves the portal code | A server that ships modified JavaScript can read the CEK in the browser. Out of scope of the claim; closing it needs code the server does not serve (a signed extension or a native client). |
| A device that never saw a newer version can be served an old one | The high-water mark only protects versions a device has seen. Freshness against a malicious server needs an external witness. |
| Metadata is visible | Config ids, teams, versions, epochs, blob sizes, field counts and value kinds stay in the plaintext envelope; names are blinded. |

## Implementation Order

1. **Account server**: D1 schema + R2 bucket setup + config CRUD endpoints + token rotation + IP binding
2. **Account server**: Passkey registration with PRF extension support + X25519 identity key storage + `storageKeyId` generation
3. **Account server**: CEK handoff endpoints (admin encrypts for member's X25519 key, member accepts)
4. **Account server**: Static config setup page with CSP + SRI
5. **CLI**: Platform-native secure storage abstraction (`keyctl` / Keychain / DPAPI / file by opt-in)
6. **CLI**: `rediacc-store-adapter.ts` implementing `StoreAdapter` interface
7. **CLI**: Browser-based setup flow (server relay for the passkey_secret handoff, store in native storage by `storageKeyId`)
8. **CLI**: Device code relay with ephemeral X25519 handoff, pairing code and nonce
9. **CLI**: Selective encryption (encrypt values, keep version/id plaintext)
10. **E2E tests**: Full push/pull/sync cycle + token rotation + member add/remove + relay setup + native storage on all 3 platforms

## FAQ

### Why three encryption layers instead of two?

Two layers (client CEK + server org passphrase) protect against most threats, but leave a gap: a revoked member who already has the CEK can decrypt any previously-downloaded configs indefinitely. The third layer (SDK) adds a **live check** requirement: every pull and push fetches the epoch key from the server with a valid config token, and the server deletes a removed member's tokens. Layer 1 does not stop the server, which holds `sdkMaster`. Three layers, three independent revocation points:

- **Outer (org passphrase)**: Revoked by token rotation
- **Middle (CEK)**: Revoked by CEK rotation (requires admin, heavy operation)
- **Inner (SDK)**: Revoked instantly by server (stop serving SDK to the user)

### Why is the SDK inside the CEK layer (not outside)?

Layer order: `orgEnc(clientEnc_CEK(serverKeyEnc_SDK(plaintext)))`. The CEK layer wraps the SDK layer. This means the server — which holds the SDK — still can't decrypt configs because the CEK layer blocks access. If the SDK were outside the CEK layer, the server could strip the SDK layer and expose `clientEnc(plaintext)`, reducing the security model. With SDK inside CEK, the server
has the innermost key but can't reach it through the middle layer it doesn't control.

### How does SDK revocation work for removed members?

The server stops deriving `sdk_derived` for that user. No cryptographic rotation needed.

1. Admin removes the member → server deletes their slots and config tokens
2. The member's next request → refused; no `sdk_derived` is served
3. Member is stuck with `serverKeyEnc_SDK(values)` they can't decrypt

Even if the member saved a previously-received `sdk_derived`, it only decrypts configs from that specific time window (e.g., the 5-minute window it was derived for). Configs pushed after their removal use a new epoch → new derived key → inaccessible to the removed member.

This is much lighter than CEK or `sdkMaster` rotation (which require re-encrypting all configs).

### Can the server rotate the `sdkMaster` without admin help?

No. The SDK layer is inside the CEK layer: `clientEnc_CEK(serverKeyEnc_SDK(plaintext))`. To re-encrypt with a new `sdkMaster`, someone must first remove the CEK layer, which requires the CEK — which the server doesn't have. An admin must pull all configs (decrypt all 3 layers), the server generates a new `sdkMaster`, the admin re-encrypts and pushes. This is a heavy operation
reserved for `sdkMaster` compromise scenarios, not for routine member removal. With time-windowed derivation, even a compromised `sdk_derived` only exposes configs from one time window.

### Does the SDK add extra API calls?

Minimal impact. Only crypto operations (session, pull, push) return `{ newServerToken, server_secret, sdk_derived }` — non-crypto operations (list, delete, members) only return `{ newServerToken }` to avoid sending unnecessary key material. In the typical pull → edit → push workflow, the pull provides the `sdk_derived` and the push uses the cached copy. The only extra call is a
session bootstrap when the 30-second cache expires and the CLI needs to push without a prior pull. In practice, most operations are 1 API call.

### Why is the SDK time-windowed instead of a fixed key?

A fixed SDK, once captured, decrypts ALL configs forever. A time-windowed `sdk_derived` only decrypts configs from its specific time window (default: 5 minutes). The master SDK (`sdkMaster`) never leaves the server — the client only receives derived keys:

```
sdk_derived = HKDF(sdkMaster, floor(timestamp / 300))
```

Same master + same time window = same derived key (deterministic). Different window = completely different key. The server stores the `sdkEpoch` (an integer) with each config entry, so it can re-derive the correct key on pull — even hours or days later.

If a removed member saved an `sdk_derived`, they can only decrypt configs from that 5-minute window. All configs pushed after their removal use different derived keys they never received.

### Does time-windowed SDK affect concurrent team work?

No. Team members working within the same time window get the same `sdk_derived` — all operations within the same 5-minute window use the same derived key. The epoch is stored **per config entry** (when it was pushed), not per user or per pull. So:

- Alice pushes at 15:02, Bob pulls at 15:04 → same epoch → same `sdk_derived` → works
- Carol pushes at 15:08 → new epoch → new `sdk_derived` → stored with the config
- Alice pulls at 18:30 → server reads the stored epoch → re-derives the correct key → works

Version conflicts are handled separately by the plaintext `version` field — completely independent of the SDK mechanism.

### Why split storage between D1 and R2?

Cloudflare D1 has a 100 KB limit per SQL statement. Encrypted configs (especially teams with many machines and SSH known_hosts) can easily exceed this. R2 has no practical size limit (5 TB per object). So:

- **D1**: Lightweight metadata — version, sdkEpoch, R2 key pointer, hmac, signature, team/org references. Used for conflict detection, listing, and access control without touching encrypted data.
- **R2**: Encrypted blobs — the actual triple-encrypted config data. One object per config version.

For Node.js standalone deployments, encrypted blobs are stored in RustFS (S3-compatible, self-hosted). Both R2 and RustFS use the S3 API, so the same code path works for both — only the endpoint and credentials differ.

### Why not just encrypt the entire config file as one blob?

The config is stored as one encrypted blob in R2 (all sections together). But the **metadata envelope** (version, id, sdkEpoch, hmac) is stored separately in D1 as plaintext. This lets the server do operational tasks (conflict detection, listing, access control) on the plaintext envelope without decrypting anything. If everything were a single opaque blob including the version
number, every conflict check would require a full decryption round trip.

### Why do we need two encryption layers (client + server)?

Each layer protects against a different threat:
- **Client-side (CEK)**: Protects against a rogue server operator or compromised server code. Even during request processing, the server only sees `clientEnc(values)` — still encrypted.
- **Server-side (org passphrase)**: Protects against database theft. A DB dump yields `orgEnc(clientEnc(values))` — doubly useless without both keys.

If we only had server-side encryption, a rogue operator who modifies server code could log plaintext configs. If we only had client-side encryption, a DB breach would expose client-encrypted blobs that might be vulnerable to future attacks on the client-side key.

### Why split the CEK derivation between client and server?

Neither party alone can derive the encryption key:
- **Rediacc (server)** has `server_secret` but not `passkey_secret` → can't derive CEK
- **Stolen passkey** has `passkey_secret` but not `server_secret` → can't derive CEK
- **Stolen token file** has `storageKeyId` and `serverToken` but `passkey_secret` is in native secure storage → can't derive CEK

An attacker must compromise multiple independent systems simultaneously, and the rotating token limits the window to act.

### Why passkeys instead of passwords?

Passwords are reusable — the same password creates unlimited tokens and sessions. A stolen password gives permanent access until changed. Passkeys eliminate this:
- **Biometric-gated**: Requires fingerprint/face on each use
- **Phishing-resistant**: Bound to the domain — fake sites can't intercept
- **No secret to remember**: Nothing to write on a sticky note or reuse across services
- **PRF extension**: Derives a deterministic secret for encryption — passwords can't do this without additional key derivation complexity

### Why is there no password fallback?

A fallback weakens the entire system to the strength of the weakest option. If passwords are available, attackers will target them (phishing, brute force, credential stuffing). By making passkey+PRF the only path, there's no downgrade attack possible.

### Why rotating tokens instead of static API tokens?

Static API tokens are permanent — steal one, have access forever until manually revoked. Rotating tokens:
- Die after one use (next legitimate call rotates them)
- Are IP-bound on first use (different IP = rejected)
- Expire 7 days after the request that minted them, even if unused (the CLI renews through its login token)
- Encrypt the org passphrase (token IS the decryption key for the next operation)

A stolen rotating token has a window of seconds to hours. A stolen static token has a window of forever.

### How does the CLI get its keys when the browser is on another machine?

Through the server relay (same pattern as GitHub CLI, `gcloud`, Stripe CLI), the only transport, so a server with no browser and WSL with a Windows browser work alike:
1. The signed-in CLI creates a device code bound to its user and prints a link plus a pairing code: `<portal>/config-remote#code=ABCD&key=<handoff_pub>&nonce=<N>`
2. The user opens the link on any device with a browser, signed in as the same account, and types the pairing code from the terminal
3. The browser handles passkey authentication and PRF derivation
4. `passkey_secret` and the nonce are encrypted with the CLI's ephemeral public key (from the link)
5. The server relays the encrypted blob (it can't read it) and deletes it on the first claim
6. The CLI decrypts, checks the nonce and stores `passkey_secret` in the native secure storage

The server only relays an opaque encrypted blob, as long as the page code it serves is unmodified.

### Why does the browser read `handoff_pub` from the URL fragment, not from the server API?

To prevent server-side key substitution. If the server provided the public key via its API, a rogue server could substitute its own key and intercept `passkey_secret`. By embedding the key in the link (which the CLI controls), the browser reads it directly from the address bar, and the fragment is never sent to a server. The server also stores a hash of the key at creation and refuses a blob sealed to any other key. The config setup page is served as a static page with CSP + SRI to prevent script
injection. The page code still comes from the same server, so this blocks a substitution through the API but not a server that ships modified page code.

### How does team member addition work without the server seeing the CEK?

Each user derives an X25519 key pair from their passkey (using PRF with a different salt). The public key is stored on the server. When an admin adds a member:
1. Admin's browser unwraps the CEK (using their passkey)
2. Browser fetches the new member's X25519 public key from the server
3. Browser encrypts the CEK with the member's public key → sends to server
4. Server stores the encrypted blob (can't read it — no private key)
5. New member authenticates, derives their X25519 private key from passkey PRF
6. Decrypts CEK, wraps it with their own wrapping key, stores `wrappedCEK`

The server relays an opaque encrypted blob at every step. This is the same pattern used by Signal and MLS for group key distribution.

### What happens if a team member loses their passkey?

If their passkey is synced via iCloud Keychain/1Password — recover it on a new device. Same passkey = same PRF outputs = same keys. No action needed.

If the passkey is truly lost — another team admin re-does the "add member" flow with the recovering member's new passkey. The admin unwraps CEK in their browser and re-encrypts it for the new member's new X25519 public key. No data loss.

If it's a solo user with no other admins — old configs are unrecoverable by design. Generate a new passkey, new CEK, start fresh. This is why we recommend at least 2 team admins.

### What happens when a team member is removed?

Three revocation actions, in order of urgency:

1. **Immediate**: Admin removes member → server deletes their slots, identity and config tokens → the next request is refused, so no `server_secret` or `sdk_derived` is served again
2. **CEK rotation (optional)**: only a rotation keeps a CEK the member kept from opening blobs written later
3. **Infrastructure (separate)**: Rotate the team SSH key on all machines (`authorized_keys`) → their local copy of the old SSH key is rejected

The revoked member may have a **local snapshot** of the last config they pulled (plaintext `rediacc.json` on their disk). This is inherent to any system that gives users access to data. The SSH key rotation (step 3) ensures their snapshot's SSH keys are stale and useless.

CEK rotation is not needed to cut server access. It is needed when a removed member may have kept the CEK and may later obtain blobs another way.

### Why store `passkey_secret` in OS-native secure storage instead of the token file?

The token file sits on disk as a regular file (protected only by 0o600 permissions). If stolen (backup leak, malware, shared filesystem), all secrets in it are exposed. Native secure storage provides OS-level protection:
- **Linux kernel keyring**: Keys in kernel memory, not user-space. Not accessible via filesystem. The CLI sets no expiry on them.
- **macOS Keychain**: Encrypted at rest by the OS. Can require Touch ID to access.
- **Windows DPAPI**: Encrypted with user's login credentials. Useless if copied to another machine.

The token file becomes a pointer (`storageKeyId`) to the secret, not the secret itself. Stealing the token file without the native storage gives the attacker a reference string and a one-use token — but no `passkey_secret` to derive the CEK.

### Why does the server generate the `storageKeyId` instead of the CLI?

The server controls the namespace to prevent collisions across orgs, teams, and config stores. Each `storageKeyId` is unique (e.g., `rdc:org_abc:team_xyz:config_123`). If the CLI generated it, two users in different orgs could collide. Server-generated IDs also enable revocation — the server can invalidate a `storageKeyId` and the CLI knows to re-authenticate.

### Can Rediacc operators read stored configs?

Not from what the server stores or relays, provided the operator stays passive and the portal code is the published code:

- **At rest**: the CEK layer needs a slot secret, which never reaches the server. The server can remove layer 3 (it can recover the org passphrase) and layer 1 (it holds `sdkMaster`), which leaves the CEK layer.
- **In transit**: CLI traffic carries only CEK-layer ciphertext; the slot secret stays in the OS keyring.
- **Not covered**: an operator who serves modified portal JavaScript can read the CEK in the browser. An operator can also withhold the newest version from a device that never saw it.

The full list of what the server can and cannot learn or do is in [Security model](#security-model).

### Does this work on both Cloudflare Workers and self-hosted Node.js?

Yes. Both runtimes use Hono (HTTP framework) and Web Crypto API (cryptography). The only difference is database transactions:
- **Node.js/BetterSQLite3**: Full transaction support for atomic token rotation.
- **Cloudflare Workers/D1**: No `BEGIN TRANSACTION`. Uses two-phase writes (create new alongside old, then delete old). If anything fails, old token still works. Stale tokens cleaned up periodically.

### What's the riskiest part to implement?

The platform-native secure storage abstraction (implementation step 5). Three different OS APIs (`keyctl`, `security`, DPAPI) with different behaviors:
- Linux kernel keyring: keys in memory, lost on reboot, readable only from a session that links the user keyring
- macOS Keychain: persistent, encrypted at rest, optional biometric
- Windows DPAPI: persistent, encrypted blob files, tied to user login

Each has different error modes, permission models, and availability guarantees. This should be built and tested as a standalone module before integrating with the rest of the system.

### Why is 2FA recommended but not mandatory (while passkey IS mandatory)?

A passkey is already multi-factor by nature — something you have (device) + something you are (biometric). Adding TOTP on top is redundant for authentication. However, TOTP adds value for **elevated operations** (adding members, deleting configs, key rotation) as an out-of-band confirmation — it proves access to a separate authenticator app, which may be on a different device than
the browser. Users who want maximum security enable TOTP. Users who find it unnecessary can rely on passkey re-authentication for elevated ops instead.
