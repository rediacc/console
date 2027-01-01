# 06 — Full CLI Reshape: Command-by-Command Mapping

User decision 2026-07-10: the FULL reshape ships in this program, not just the redesign-required verbs. No backward compatibility, no aliases, no deprecation windows (sole operator, clean break).

**THE MAPPING IS THE CONTRACT, NOT THE LEAF COUNT.** The "~90 leaves" this file once promised was retired by gate ruling R2 as bad arithmetic; spec/03's replacement figure ("162 current, 153 target") has now failed the same way (its own §6.7 header contradicts the table under it, and operator commits moved the live tree by 19 commands within days of the spec being written). A
number that its author miscomputed and that drifts with every merge cannot gate anything. What P4 is held to is the **disposition table in spec/03 §6**: every command in the live tree carries a row, and every row resolves to a real command. That is mechanically checkable now that `packages/cli/scripts/command-tree.json` exists, and unlike a number it cannot be satisfied by
accident. For orientation only, and with no contractual force: the tree is ~183 invokable commands today and the reshape lands around 165.

Design principles:
1. Nouns mirror the physical layers: `machine` → `datastore` → `repo`, plus `cluster`
(composition) and `backup` (cross-cutting).
2. Same verb = same meaning at every layer: `fork` is always CoW, `migrate` is always
move + lifecycle + health gate, `snapshot` is always a moment, `up/down` always run Rediaccfile hooks, `status` always reads.
3. Resource CRUD lives on the resource; `config` keeps only the FILE itself.
4. The simple case stays invisible: every machine gets a `default` datastore; single-machine
docker users never type `--datastore`.
5. Gating carries over by verb class (grandGuard on mutating repo verbs; cluster family
behind `REDIACC_ALLOW_CLUSTER_OPS`; hidden `run` unchanged, absolutely agent-blocked).

## 1. The tree — AS BUILT (shape verified against the live CLI, 2026-07-13; counts re-pinned by plane-coverage.test.ts)

This is no longer a target. It is a transcript of the shipped tree, generated from `packages/cli/scripts/command-tree.json` and checked in BOTH directions: every leaf below exists in the CLI, and every leaf in the CLI appears below. **273 contract commands** (139 machine-plane, 64 config-plane, 70 other; the counts `plane-coverage.test.ts` pins): every runnable command, the leaves plus the parents that also run on their own. The tree below lists the 271 leaves `check-design-tree.ts` counts in `command-tree.json`, so the two parents that also run (`repo replicate` and `backup retention`) add no rows of their own. `run` is hidden and held out of the contract.

```
rdc config:     init list show current delete set clear recover prune edit reconcile import-machine
                access {add remove ranges list}
                field {get set unset rotate list}    audit {log tail verify}
                ssh {set show remove}
                master-password {set change remove}    seal {status on off}
rdc machine:    add remove list status setup scan-keys health repair prune converge restart-services enrol fingerprint
                provision deprovision
                access {set remove show push}
                gpu {list}
                infra {set show push  tls {pull push status clear}}
rdc datastore:  create list status attach detach fork snapshot {create list} resize delete
rdc repo:       create up down status list delete undelete deleted {list} own-port fork push pull migrate promote prune
                secret {get list set unset}    sync {upload download status}
                cat diff logs exec tunnel health repair flows opens import-check
                replicate {status remove refresh}          (the parent also runs: `replicate <ref>`)
                commit branch checkout log merge gc
                resize expand trim policy {set get}
                admin {validate fsck ownership autostart {enable disable list}
                       template {list apply}  archive {list restore purge}  orphan {list delete adopt}}
                canary {create status weight remove}
                gpu {grant revoke}
                exact-browse {enable disable status}
                privilege {grant revoke show}
                freeze thaw    route {switch reset}
rdc cluster:    create scale join evict destroy status kubeconfig snapshot {create list}
                fork migrate rehearse
rdc backup:     strategy {set remove list show bind unbind}  retention {set clear preview}  snapshots {delete}  schedule  run  status  cancel  list  snapshot  restore  verify  manifests  usage  browse  download  upload  purge  reconcile  check  repair  toc-key {sync}  immutability {show set}  undelete  churn  store {key {set remove}}
rdc server:     install status upgrade backup cert {apply mint} bundle
rdc term:       connect
rdc vscode:     connect list cleanup check expose unexpose serve {status stop}
rdc ops:        up down status ssh setup check
rdc preview:    use leave status
rdc auth:         login register logout status token
rdc plan:         status refresh retire redeem upgrade  machines {list remove undo extra}
rdc vault:        enable disable status refresh versions restore rotate-key
rdc provider:     add remove list
rdc telemetry:    on off status
rdc job:        list status logs cancel gc wait dismiss   (see §9)
rdc blueprint:  list show install publish
rdc tools:      install list
rdc feedback:   report list show
rdc advisory:   list show check import
rdc stack:      propose
rdc incident:   status export declare close
rdc forensics:  verify level
rdc doctor | notices | update | version | legal credits | legal terms | completion | serve | mcp serve | run (hidden)
```

### 1.1 Where the shipped tree differs from the tree this section used to draw

Sixty-four differences. The first thirteen are deliberate and each is traceable to a ruling: the first seven are the vocabulary renames of fe8578c51b, the next six are individual rulings. The fourteenth (`backup strategy`) IS drift, and is recorded as such: it is what this gate exists to catch. The next two are a whole program landing after this transcript was drawn, and the rest are later additions.

| Was drawn as | Shipped as | Why |
|---|---|---|
| `subscription {login register logout status notices retire refresh proxy-token}` | `auth {login register logout status token}` + `plan {status refresh retire}` + top-level `notices` | Commit fe8578c51b made the nouns follow the portal vocabulary. Signing in is identity (`auth`, and `proxy-token` became `auth token`), what a repository's licence is doing is the plan (`plan`), and the account's notices are a leaf of their own. The `subscription` noun is gone. |
| `config remote {enable disable status refresh versions restore}` + `config rotate-cek` | `vault {enable disable status refresh versions restore rotate-key}` | Same rename (fe8578c51b): the encrypted config store is called the vault in the portal and the CLI. The CEK rotation moved under it as `rotate-key`, so `config` no longer carries either. |
| `machine provider {add remove list}` | `provider {add remove list}` | Same rename: a provider is an account-level resource, not a property of one machine. |
| `machine infra cert {pull push status clear}` | `machine infra tls {pull push status clear}` | Same rename: the leaves move certificates of the machine's TLS endpoint, and the portal calls them TLS. |
| `repo permission {grant revoke show}` | `repo privilege {grant revoke show}` | Same rename: the grant is about what the repository's unprivileged user may reach, which the vocabulary calls a privilege. |
| `server licence {mint}` | `server cert {apply mint}` | Same rename: `cert mint` issues the certificate for an offline install's request and `cert apply` applies one, replacing the bare `licence <domain>` form. |
| top-level `credits` | `legal credits` (and `legal terms`) | `legal` became a noun with two leaves, the document URLs and the third-party credits. |
| `config` with no `current` | `config current` | The config-universe refactor (server.json folded into per-config `account.*`, dev/prod/bench as named configs) added a "where am I connected" surface: active config, resolved account server with winning source, channel, token state, remote-store status. `show` dumps the config document; `current` answers the runtime resolution question `show` cannot. |
| `storage create \| delete` | no `storage` noun | Gate ruling R3 first renamed the pair `storage add \| remove`, since a storage entry REGISTERED an existing external endpoint rather than creating one. PLAN-backup-program H1 then deleted the whole noun (`add remove list import browse prune`): backups have one destination kind, the S3-compatible chunk store behind the account server, so a registry of external endpoints, and the rclone that reached them, had nothing left to serve. |
| `machine` with no `infra` | `machine infra {set show push}` + `machine infra cert {pull push status clear}` | The config exodus (§5.2 / w2a) moved `config infra *` and `config cert-cache *` onto the machine noun. Seven leaves this section simply never listed. |
| `repo replicate {status remove}` | `repo replicate <ref>` (actionable parent) + `{status remove refresh}` | `refresh` was a CONDITIONAL in the table below: delete it if it only reconciles, keep it if it forces a re-fork. It forces a re-fork, so it stays, and its help says so. The parent keeps its bare create form (spec §5.4), which makes it an actionable parent — that is load-bearing, see §7's Commander note. |
| `cluster snapshot` | `cluster snapshot {create list}` | R2-F13 landed it as a group, matching `datastore snapshot`. |
| `machine query` | `machine status` | §5.2. Recorded here because the `--fix` map in `scripts/gates/check-cli-docs.ts` had the rename pointing the WRONG WAY and would have rewritten correct docs into broken ones. |
| `backup strategy {set remove list show}` | `backup strategy {set remove list show bind unbind}` | `bind`/`unbind` landed with the backup-strategy binding work in #524 and this transcript was not updated with them. Caught only when `check:ci-design-tree` was run locally: that gate is in `npm run ci` but no workflow invokes it, so main merged the drift green. |
| `backup` with no chunk-store verbs | `backup {snapshot verify manifests usage browse}` + `backup retention {set clear}` | The backup-storage program replaced the rclone/OneDrive push with a content-addressed chunk store, and seven leaves came with it: `snapshot` writes, `verify` checks a stored snapshot end to end, `manifests` and `usage` read the store, `browse` lists what a repository actually contains, and `retention {set clear}` is the policy the pruner reads. `restore` was already drawn, but it now materializes a chunk-store snapshot rather than a pushed image. Not drift in the §1.1 sense: the program is documented at `docs/backup-storage/`, and this transcript simply postdates it. |
| `storage browse` as the only file listing | `backup browse` (local, read-only; `--at` for a stored snapshot) | `storage browse` listed a live rclone remote and went with the `storage` noun (PLAN-backup-program H1). `backup browse` answers what is inside a REPOSITORY, and without `--at` it answers without a server, a network, or credentials, which is what makes it usable in a disaster. The manifest maps grid cells to the SHA-256 of their CIPHERTEXT and carries no filesystem data, so `--at` reads the encrypted listing `backup snapshot` stores beside the manifest rather than the manifest itself. The reasoning and the staged plan are at `agent/plans/PLAN-chunk-store-browse-DECISION.md`. |
| `config remote {enable disable status refresh}` | `config remote {enable disable status refresh versions restore}` | PLAN-config-sync-hardening T16 (operator ruling 2026-09-25, "plus versioning"): the server kept every pushed version but no client could reach one. `versions` lists them; `restore <version>` publishes an old version as the NEWEST one through the normal compare-and-swap push, so the rollback defences stay intact. |
| `subscription {login logout status refresh}` | `subscription {login logout status refresh proxy-token}` | PLAN-cloudflare-proxy: `proxy-token` mints a short-lived `proxy:exec` token from the device's login for `rdc --proxy`; stdout carries only the token. |
| `machine` with no `converge` | `machine converge` | PLAN-renet-runtime-converge: restarts every repository daemon still on an older runtime layout, one repository at a time, so a renet upgrade moves them onto the current one. The CLI runs it after a renet upload; the verb previews the plan (`--dry-run`) or resumes a failed pass. |
| `machine` and `repo` with no `gpu` | `machine gpu list` + `repo gpu {grant revoke}` | PLAN-gpu-device-grants C1/C2: `machine gpu list` reads a machine's GPUs, CDI devices and the repositories each device is granted to; `repo gpu grant\|revoke` hand a repository a CDI device (or take it back) and mirror the grant into the config. All three run on the machine, so they are machine-plane and proxy-capable. |
| `backup retention {set clear}` | `backup retention {set clear preview}` + `backup snapshots delete` | The backup-storage retention work: `retention preview` reads what the next sweep would delete and the space it frees without deleting anything, and `snapshots delete` is the manual single-snapshot delete that runs the same prune as the sweep. Both postdate this transcript. |
| `backup` with no critical-tier verbs | `backup {churn undelete}` + `backup immutability {show set}` | PLAN-backup-critical-tier: `churn` measures a repository before a target is set, and the other three manage delayed deletion. |
| `backup` with no integrity verbs | `backup {check repair}` + `backup toc-key sync` | PLAN-backup-integrity: `check` proves a snapshot opens with the passphrase, `repair` re-uploads a corrupt chunk from the machine's anchor, and `toc-key sync` installs the browse-listing public key. |
| `machine` with no `restart-services` | `machine restart-services` | PLAN-renet-runtime-converge: restarts the renet daemons that still run a replaced binary, one unit at a time, each confirmed live on the installed binary before the next, and with `--include-docker` also each repository's supervisor. This transcript postdates it. |
| `machine` with no `enrol` | `machine enrol <machine>` | PLAN-machine-access-approvals MA15: first contact with a machine. One password login (from `--password-env` or a hidden prompt, never argv) installs the org's trust line through renet and pins the host key. The password is taken once and written nowhere. It reaches the machine, so it is machine-plane. This transcript postdates it. |
| `config` with no `access` | `config access {add remove ranges list}` | PLAN-ssh-key-source-ranges: the config-wide registry of SSH keys and their allowed IPv4 and IPv6 source ranges. `add --hosted-executor` attaches the ranges of the hosted executor; `ranges` edits a key's ranges and `list` reads them. |
| `machine` with no `access` | `machine access {set remove show push}` | PLAN-ssh-key-source-ranges: assigns a key to a machine with per-machine range overrides, shows the access lines in effect, and `push` writes them to the machine (`--dry-run` previews; a push that would lock out the current session is refused). All four run on the machine side or edit the config, so they are machine-plane. |
| `repo` with no `prune` | `repo prune` | PLAN-repo-docker-storage-prune: classifies a repository's Docker storage (unused images, build cache, stopped containers, orphan overlay2 directories) and reclaims it. It is a dry run unless `--apply`, and `--apply --offline` also stops the repository's daemon for the run. It runs on the machine, so it is machine-plane and proxy-capable. |
| no `server` noun | `server {install status upgrade backup licence {mint} bundle}` | Installs the self-hosted account server (Elite) as a repository on a machine, then checks, upgrades (forking a rollback point first), backs up and licenses it. `bundle` builds the offline bundle on a connected machine, `licence mint` issues the certificate for an offline install's request (`licence <domain>` still applies one), and `install --offline` and `machine setup --offline` consume the bundle, so they are flags rather than leaves. A whole program landing after this transcript was drawn; `rdc serve` (the executor) is a different thing. |
| `repo` with no `permission` | `repo permission {grant revoke show}` | A repository's Rediaccfile `up()` and `down()` run as the unprivileged universal user; `grant` widens what they may reach (a path with `--path`, or root with `--root`), `revoke` narrows it and `show` prints the grant in effect. Each runs a repository_permission_* renet function on the machine holding the repository, so all three are machine-plane and proxy-capable. |
| `config remote` with a `master-password change` verb | `config remote` without it | The password slot of the config key was removed (migration 0095 deleted the password rows), so the verb that re-wrapped the key under a new password has nothing left to change. |
| no `preview` noun | `preview {use leave status}` | Tests a pull request's build on the operator's own machines: `use` switches this config to a preview's CLI and server, `leave` returns to the published builds, and `status` shows which preview the config is on. |
| `backup` with no image transfer | `backup {download upload purge reconcile}` | The backup-local-image work: `download` copies a repository's image from a machine to a local directory or external drive (rsync delta, resumable, sha256-verified) and `upload` sends such an image to a machine and registers it as a new repository. `purge` deletes every stored snapshot of a repository from the chunk store while keeping the repository, and `reconcile` resets the repository's stored-bytes ledger to what the store holds, never deleting a chunk. All four postdate this transcript. |
| `job {list,status,logs,cancel,gc}` | `job {list,status,logs,cancel,gc,wait}` | `job wait` resumes following a job from its ticket, acknowledges it and exits with the job's own exit code, so a script can follow a `--background` job without polling `job status`. |
| no `tools` noun | `tools {install list}` | PLAN-cli-tofu-toolchain: `install` downloads the pinned OpenTofu release, checks its SHA-256 against the checksum built into the CLI and places the binary in the CLI's tools directory; `list` shows the provisioning engine the CLI would run and each OpenTofu version found, with its source. A tool is neither a machine, a repository nor a job, so the verbs get a noun of their own. |
| `machine` and `repo` with no health repair verbs | `repo health`, `repo repair` + `machine repair` | PLAN-health-checks-local: `repo health` runs a repository's Rediaccfile `health()` checks and exits 0 (ok), 1 (warning) or 2 (error); `repo repair` runs the `repair()` functions their declared class allows and then `health()` again; `machine repair` runs the safe fixes for a machine's health findings and re-checks, and `--set-window` stores the machine's maintenance window. |
| `job {list,status,logs,cancel,gc,wait}` | `job {list,status,logs,cancel,gc,wait,dismiss}` | PLAN-renet-restart-cycle-defects D4: `dismiss <id...>` or `dismiss --stale [--older-than]` gives up local job tickets (an `expired` event with reason dismissed), with no machine call, so a ticket whose job is gone stops printing "steps pending" on every command. Not drift: the verb landed with the ticket-expiry fix (e573d1e0d) after this transcript. |
| no `version` or `legal` commands | `version` + `legal` | PLAN-terms-acceptance Design 7: `version` prints the CLI version, platform, update channel and the active licence; `legal` prints the document URLs for the user's language, the current terms version and the accepted version, and the licensor and contracting entity. Both take only `--json`, so they are leaves with no noun of their own. `--version` is unchanged. |
| no `subscription register` | `subscription register --email <address> [--server <url>]` | A first-time user without an account starts from the CLI: `register` validates the address, picks the region, and runs the same device-code authorisation as `login` with the email attached, then prints the login summary. A leaf under the existing `subscription` noun. |
| no `subscription notices` or `subscription retire` | `subscription notices` + `subscription retire <guid>` | PLAN-account-notices: `notices` lists the account's notices (licence expiry, backup health and the like) without opening the portal, and `retire` retires a repository's licence by GUID on the account server. Both are leaves under the existing `subscription` noun. |
| no `config import-machine` | `config import-machine <machine> --from <config> [--dry-run] [--strategy-from-source]` | PLAN-hostinger-to-bench Design 5: moving a machine between named configs by hand-editing JSON dropped its datastores, repositories and backup bindings, and a name clash silently overwrote the target's entry. The verb plans the whole import first (machine, datastores, strategies, bindings, repositories, tags), refuses a clash on a different identity, and writes nothing under `--dry-run`. |
| `repo admin` with no orphan verbs | `repo admin orphan {list delete}` | Worklist #48d790e1: a repository image whose GUID left every config could not be removed, because `repo delete` resolves only config refs and `machine prune --orphaned-repos` deletes every orphan on the machine at once. `list <machine>` judges each image with the verdict `machine prune --orphaned-repos` reaches, and `delete <guid>@<machine>` removes exactly one orphan through renet `repository_delete`, refusing a GUID any readable config names. Both judge against the caller's configs, so neither is proxy-capable, and `machine prune` joins them because its `--orphaned-repos` and `--prune-unknown` flags decide at runtime. |
| no `feedback` noun | `feedback {report list show}` | PLAN-rdc-feedback C3/C4: `report` files a redacted report of a failed command (the last one with `--last`) with the account service, and `list` and `show` read the reports the caller filed. All three talk to the account service only and reach no machine, so they are other-plane. A report is neither a machine, a repository nor a job, so the verbs get a noun of their own. |
| no shell completion | `completion <bash\|zsh\|fish\|pwsh>` | Prints the completion script for the named shell; the script asks the hidden `__complete` entry for candidates, so names of machines, repositories and configs complete from the active config. A leaf with no noun of its own, like `version` and `legal`. Not drift: it postdates this transcript. |
| `repo` with no forensic reads | `repo {flows opens}` | PLAN-forensics-investigation: `flows` lists a repository's recorded network flows and `opens` its recorded file opens over a time window, each with gap rows where no evidence exists. Both read the account server only (the `forensics:read` scope on a paid plan) and reach no machine. |
| no `incident` noun | `incident {status export declare close}` | PLAN-forensics-investigation D4, D7: incidents are declared in the web console or by `declare` (FI8), which writes the account record and its eviction hold first, then runs the forensic fork and the switch to full capture as child rdc commands, and `close` ends the hold; `status` lists them or shows one with its deadline clocks, and `export` writes the incident's window, raw chain files and their verification to a directory. An incident is neither a machine, a repository nor a job, so the verbs get a noun of their own. |
| no `forensics` noun | `forensics {verify level}` | PLAN-forensics-investigation D5: `verify` recomputes the audit day-file chain and the signed batch chains of an evidence directory on the workstation, under machine keys from outside the directory (`--machine-key`, or the keys the account server pinned for the incident the directory names). `level` (FI8) sets a machine's capture level (basic, standard or full) as one forensics_level job on the machine plane. |
| no web-exposed editor | `vscode {expose unexpose}` | PLAN-vscode-browser-exposure V3: `expose` runs the repository's pinned code-server container on its own Docker daemon behind the route server's portal-token gate as one repository_vscode_expose job and prints the editor's URL; `unexpose` removes the container as one repository_vscode_unexpose job. Both are machine-plane. The editor is opened from the web console, which mints the token, so no SSH tunnel is held. |
| `config` with no `master-password` | `config master-password {set change remove}` | The master password stacks a second slot on top of the keyring seal of a remote-enabled config: `set` adds it from a prompt (entered twice), `--password-file` or stdin, `change` re-wraps the key under a new one, and `remove` returns the config to the keyring seal alone. |
| `config` with no `seal` | `config seal {status on off}` | A remote-enabled config is sealed by default, its secrets encrypted on disk under a random key held in the OS keyring. `status` shows the mode, `on` seals a config again and `off` opts one out and keeps its secrets in plaintext. |
| `plan {status refresh retire}` | `plan {status refresh retire redeem upgrade}` | Two leaves of the account's plan that the portal already offered. `redeem <code>` redeems a campaign code for the organization of the current sign-in: it shows the campaign terms, asks for the global `--yes` confirmation, and needs a login that carries the `campaign:redeem` scope. `upgrade` opens the portal Subscription page, where the owner changes the plan, and prints the URL under `--no-open`. Both belong under `plan` because they change what the plan allows. |
| `plan` with no `machines` | `plan machines {list remove undo extra}` | PLAN-license-machines LM6: a license covers a number of machines, so the plan has to say which. `list` prints the machines with their state, `remove` frees the place of one, `undo` takes a removal back within its 24 hours, and `extra` chooses which machine counts as an extra one (`--off` takes the choice back). All four ask the account server and reach no machine, so they are other-plane and sit under `plan` and not under `machine`. |
| `repo` with no `freeze` or `thaw` | `repo {freeze thaw}` | `freeze` answers 503 on the repository's hosts and pauses its write-capable containers until `thaw` or the `--max` self-thaw, so a maintenance window never serves a half-written state. `thaw` resumes what `freeze` paused and restores the routes, and leaves a repository that is not frozen as it is. |
| `repo` with no `route` | `repo route {switch reset}` | A blue-green switch: `switch` points a grand repository's public routes at the matching containers of one of its forks with no data swap, and `reset` points them back. Both repositories keep running on their own data. |
| no `advisory` or `stack` noun | `advisory {list show check import}` + `stack propose` | The curated-advisory program: `advisory` lists, shows and imports the signed feed (every entry verified under the signing keys shipped with the CLI) and `check` runs an advisory's probe spec over a repository's running containers. `stack propose` reads a repository's containers and proposes the stack labels the evidence supports, calling no model and storing nothing. |
| `repo` with no `import-check` | `repo import-check` | PLAN-comparison-import CM4: looks at an existing machine, source tree or this computer without changing it, says which applications can move into a repository, and prints the changes and commands in order. It lives under `repo` because that is where the result lands; `config import-machine` copies config records and is a different job. |
| `plan` with no `machines` | `plan machines {list remove undo extra}` | PLAN-license-machines LM6: a license covers up to 5 machines at the same time, so the plan needs a view of them. `list` shows which machines are new, covered, over the plan or removed; `remove` frees a machine's place at once while what runs on it keeps running; `undo` takes a removal back for a short time; `extra` chooses which machine counts as the extra one while more run than the plan covers. |
| `machine` with no `fingerprint` | `machine fingerprint --ip <address> [--port <port>]` | Shows the SSH host key fingerprints of a server before it is added, for a person to compare with the ones the provider shows. It logs in nowhere, changes nothing and needs no entry in the config, so it is other-plane, and an AI cannot run it. |
| `repo` with no `exact-browse` | `repo exact-browse {enable disable status}` | PLAN-backup-toc-exact-opt-in X2: the file list of a backup is exact only while a second copy of the repository's encryption key stays in the machine's kernel memory, so it is off by default and a choice per repository. `enable` shows what that means and asks, `disable` turns it off and removes the key at once (for every repository of a machine with `-m` and no repository), and `status` shows the setting, the key and where the next file list will come from. |
| `repo admin orphan {list delete}` | `repo admin orphan {list delete adopt}` | `adopt <guid>@<machine> --key-of <repository>` makes a config entry for a disk that no config names any more, with the disk key of another repository, for an app that lost its entry while a fork still has the same key. Only a person at a terminal can run it, and it leaves the machine as it is. |
| `repo delete` with no way back | `repo undelete` + `repo deleted list` | A deleted original stays on its machine for at least seven days. `deleted list` shows what the machines keep and until when, and `undelete` brings one back by its name or its GUID. |
| `repo` with no `own-port` | `repo own-port` | Gives a port of an app its own number on the machine, for an app that shares a machine with another copy of itself. |
| no `blueprint` noun | `blueprint {list show install publish}` | Ready-made apps: `list` and `show` answer from the packages that rdc carries, `install` puts one into a repository of its own and tests it, and `publish` opens it. An app of the user's own keeps its way through `repo create` and `repo up`, so the noun stands beside `repo`. |
| `backup` with no `store` | `backup store {key {set remove}}` | A backup store of the customer's own has two keys. The account server holds the one that cannot delete, and these two commands save and remove the one that can, in the config only. A person alone runs them. |
| no `telemetry` noun | `telemetry {on off status}` | Usage data leaves a device only after a yes, so the answer needs a command that gives it, takes it back and shows it. |

Four families were built by operator commits AFTER this tree was drawn. They exist in the live CLI today, so P4 recontracts them; it does not invent them. **All four were ruled on 2026-07-13** (spec/03 §9) and are folded into the §1 tree above:

| Family | Leaves | RULING |
|---|---|---|
| `job {list,status,logs,cancel,gc}` | 5 | **KEEP as a noun** (reasoning in §9). A job is **EXECUTOR-BORN**: `rdc serve` sets `detached` itself for detachable commands (the container tier sleeps after 2-5 min idle), plus a global **`--background`/`-b`** fire-and-forget for direct CLI use (R-P4-2v2, merged from two operator rulings — spec/03 §5.13) |
| `repo canary {create,status,weight,remove}` | 4 | **KEEP under `repo`.** Same subject (a repo's traffic); a new noun for 4 leaves is not earned |
| `repo replicate refresh` | 1 | **Conditional:** DELETE if it only reconciles (the create form is already the declarative surface, spec/03 §4.4); KEEP if it forces a re-fork now, and say so in its help |
| `config rotate-cek`, `serve` | 2 | **Both stay top-level.** The CEK is the key the config is encrypted under (not a field value) and has a portal wizard; `serve` is the other end of `--proxy`, and the two are one wire |

## 2. ELIMINATED commands (deleted with their machinery)

| Command | Why gone |
|---|---|
| `config machine set-ceph` | Ceph is a datastore-backend property → `datastore create --backend rbd ...` |
| `datastore init` | replaced by `datastore create` (named, multi-datastore) |
| `datastore unfork` | replaced by `datastore detach --discard` |
| `cluster install` | folded into `cluster create` (Ceph-first ordering is renet's job, not a user step) |
| `config cluster add-pool` | pools declared at `cluster create` / edited via `cluster scale` |
| `machine backup *` (5 leaves) | unified into `rdc backup` |
| `repo backup {list, schedule}` | unified into `rdc backup` |
| `config backup-strategy {set,remove,list,show}` | unified into `rdc backup strategy *` |
| `repo mount` / `repo unmount` | folded into `repo up`/`repo down` (+ `--no-start` flag for mount-only); LUKS open/close is an implementation detail users never needed separately |
| `repo takeover` | renamed `repo promote` (says what it does) |
| `repo validate`, `repo fsck`, `repo ownership`, `repo autostart *`, `repo template *` | moved under `repo admin *` (niche plumbing out of the daily surface) |
| `machine containers`, `machine services`, `machine repos` | folded into `machine status` sections (today's `machine query --containers` etc.; `query` renamed `status`) |
| `machine create` / `machine delete` | replaced by `machine add` / `machine remove` (the config-CRUD names; one pair, not two) |
| `config machine {add,remove,list,scan-keys,setup}` | moved to `machine add/remove/list/scan-keys/setup` |
| `config provider {add,remove,list}` | moved to `machine provider *` |
| `config storage {import,remove,list,show}` | moved to `storage import/delete/list/browse`, then deleted with the whole `storage` noun (PLAN-backup-program H1) |
| `config repository {add,remove,list,list-archived,restore-archived,purge-archived}` | `add/remove/list` die with GUID-mapping being internal; archive verbs move to `repo admin archive {list,restore,purge}` |
| `config cluster {add,list,remove}` | `cluster create` declares + provisions (with `--declare-only` for the old two-phase flow); `cluster status` lists; `cluster destroy` removes |
| `config infra {set,show,push}` + `cert-cache {pull,push,status,clear}` | moved to `machine infra *` (infra is a machine property) |
| `subscription activation status`, `subscription repo status`, `subscription refresh {activation,repos,repo}` | flattened into `subscription status [-m M]` and `subscription refresh [-m M] [--repo N]` |
| `vscode serve status/stop` | kept but likely `vscode serve {status,stop}` unchanged — no elimination, listed for completeness |
| Whole-cluster fork's `dstAgents >= srcAgents` constraint | not a command, but the flag contract changes: `cluster fork --cluster <dest>` no longer requires agent-count symmetry (anchor + rejoin) |
| `machine rename` / `storage rename` | **names are identity (R2-F4)**: name-based cross-references with no referential-integrity machinery make rename a dangling-reference factory; delete + re-add is the rename |
| `backup now` | renamed `backup run` (R2-F16 — "now" is not a verb; matches `kubectl create job --from=cronjob` muscle memory) |

## 3. REPLACED / CHANGED commands (same intent, new contract)

| Today | Target | Change |
|---|---|---|
| `datastore fork --pool --source --dest` | `datastore fork <name> --tag T [--attach-to M --writes local\|ceph]` | named datastores; attach requires explicit `--writes` on forks (fails without) |
| `datastore status/resize` | same verbs, but take `--name` (multi-datastore) | |
| `repo create --name X -m M` | `repo create X --machine M` OR `repo create X --datastore D` (exactly one; k8s ALWAYS --datastore; `--cluster` dies) | placement stated once at birth; 02 §7 |
| `repo fork --parent P --tag T [--cluster C]` | `repo fork P --tag T` — no runtime flag at all | the flag-based seam dies: the parent's placement determines docker-vs-k8s, `RepoRuntime` dispatches; internals for k8s = clone the repo folder + volumes in the datastore + re-render manifests (RADOS-ns/csi path deleted; single-snapshot atomicity across a repo's volumes) |
| `cluster fork --name --tag --cluster DEST` | `cluster fork --name --tag --to <machines\|cluster> [--writes ceph\|local] [--up]` | hot group-snap fork; ephemeral test clusters via `--writes local`; any dest node count |
| `cluster migrate --name --to` | same, but in-Ceph = fenced datastore remap (no data copy); cross-site = snapshot+diff pipeline with down()/up()/health gate | |
| `repo migrate` | unchanged UX; gains the health gate + role env | |
| `repo secret *` | unchanged UX; k8s repos now materialize secrets as k8s Secret objects at up() | fork-empty policy extends to namespaces/clusters |
| `repo up/down` | unchanged UX; inject `REDIACC_ROLE`/`REDIACC_WRITES`/`REDIACC_DATASTORE`; k8s: generate `local` PVs + ds node-affinity | |
| `machine query` | `machine status` (rename; section flags kept) | |
| `cluster create --name` (provider preset via `config cluster add`) | `cluster create --name --provider ... --pool ... [--declare-only]` one-step | KVM topology flags (`--net-name/--net-base/...`) move here |

## 4. NEW commands

| Command | Purpose |
|---|---|
| `datastore create --machine M [--name D] [--backend local\|rbd] [--size]` | ADDITIONAL named datastores only. `machine setup` auto-creates the `default` datastore (local, /mnt/rediacc) — single-machine users never touch this command; `repo create` without `--datastore` targets `default` |
| `datastore attach <name> --to M [--writes local\|ceph]` / `datastore detach <name> [--discard]` | mobility + the fork-write contract; fencing on attach |
| `datastore snapshot create/list [--group <cluster>]` | the consistent-moment primitive (BTRFS local / rbd snap / rbd GROUP snap) |
| `repo replicate --name --replicas N --refresh <d> [--headless]` | read replicas (05 §1) |
| `cluster rehearse --name [--snapshot S] --on <machine>` | boot snapshot as throwaway fork, health-gate, report, discard |
| `repo logs <repo> [--container C] [-f]` | application logs — the #1 operator verb was missing entirely (R2-F14; today only hidden agent-blocked `run container_logs`) |
| `repo exec <repo> [--container C] -- <cmd>` | blessed exec path (R2-F14; today an undocumented `term connect -c` side door) |
| `cluster snapshot create/list --name C` | porcelain for the cluster-consistent moment (R2-F13; plumbing = `datastore snapshot --group`, which stays) |
| `config reconcile` | rebuild the config's `state` bucket from machine truth via `renet list all --json` (R2-F2; also the repair path the derived-routing mismatch error suggests) |
| `repo replicate {status,remove}` | replicate creates ongoing managed state; it gets CRUD from birth (R2-F17), plus replica visibility in `repo status` |
| `cluster join <machine> --cluster C` | adopt an EXISTING registered machine as a k8s agent (CA-token join — the anchor+rejoin machinery makes this cheap). Today membership only enters via pool provisioning; arbitrary machines cannot be enrolled |
| `cluster evict <machine>` | remove a SPECIFIC node: drain → fence → delete Node object → deregister (the codified F3 failover sequence as a verb). Today's `scale` only trims LIFO from the top pool index and cannot target a node |
| `repo admin archive {list,restore,purge}` | relocated archive verbs |
| `backup restore` | first-class restore (today only a hint + pull) |
| image-into-cluster step | minimal viable: part of k8s `repo up()` flow (build + `ctr images import`); a standalone `repo build` verb is optional — P0 spec decides |

## 5. KEPT AS-IS (unchanged surface)

`repo` daily verbs (create/up/down/status/list/delete/fork/push/pull/cat/diff/tunnel/sync/ secret/commit/branch/checkout/log/merge/gc/resize/expand/trim/policy), `term connect`, `vscode *`, `ops *`, `doctor`, `credits`, `update`, `mcp serve`, hidden `run`, `config` file-level verbs (init/list/show/delete/set/clear/recover/prune/edit/ field/audit/remote/ssh).

## 6. Addressing model: positional names, derived machine, `@place`

Root cause being fixed: config never stored a repo's machine (`repositories` is a flat name-keyed record, no machine field) — hence `-m` on every verb. The redesign adds placement (repo → datastore) and attach state (datastore → current mounter machine), making the machine DERIVABLE. On top of that:

1. **Positional primary name** per noun: `rdc repo up shop`, `rdc machine status prod-1`,
`rdc cluster fork prod --tag staging`. `--name` dies (the noun already names the kind).
2. **`--machine` disappears from repo verbs** (derived via placement). The ONE exception is
`repo create`: placement is stated once at birth with exactly ONE flag — `--machine prod-1` (docker shortcut: the machine's `default` datastore) or `--datastore ds-alpha` (docker tiering AND the mandatory k8s form; the datastore implies its cluster, so `--cluster` on create dies). **Kubernetes repos always name their datastore** — placement in a cluster is consequential (home node,
failover group, fork-affinity, snapshot group) and nearly immutable, so it is never defaulted (02 §7). Ambiguity anywhere else is always an error listing candidates, never a guess.
3. **`@place` address**, composing with the existing fork colon: `repo[:tag][@place]` —
`shop`, `shop:test`, `shop@backup-1`, `shop:test@prod-1`. A "place" is a machine OR a cluster (one namespace; config knows the type; name collisions refused at config time). Unifies targets: `repo push shop --to backup-1`, `term connect prod-1` (machine shell) vs `term connect shop@prod-1` (repo shell).
4. Resource names forbid `:` and `@` (create-time validation). `--datastore` only at
`repo create`; `--to` only for targets. MCP/agent schemas stay named-parameter (unaffected). 4b. **`@place` conflict rule (R2-F10)**: for a live repo, placement is derived, so `@place` is either redundant (matches) or CONTRADICTORY — a contradiction always ERRORS listing both ("shop is placed at prod-1; you addressed shop@other — for the pushed backup copy use `backup restore`, for
a move use `repo migrate`"). Silent retargeting never happens; `repo up shop@other` must not be an action-at-a-distance deploy. The P0 spec carries a per-verb table of where `@` is accepted at all (legitimate referents: backup artifacts, `term connect` targets, `--to` destinations). 4c. **`term connect <name>` namespace collapse (R2-F11, resolved by the ambiguity rule)**: repos and
places are separate namespaces; a bare name that matches BOTH a repo and a place errors demanding qualification (`term connect shop@prod-1` for the repo shell, or rename one of them). No global repo-vs-place collision refusal (too heavy a tax for one verb), no marked form — the existing "ambiguity is always an error, never a guess" rule covers it at collision time only.
5. **Semantic decision (spec item)**: placement is single-valued; repo names unique per
config. A `push`ed copy on another machine is a BACKUP ARTIFACT, not a second live repo, until restored/promoted under a name. (Today "push and the same name runs in two places" — that behavior is retired.)
6. Rejected alternatives, for the record: kubectl-style default-machine context (mutable
global state + destructive verbs + agents = surprising targets); resource URIs (ceremony). Note the repo's docs validators (`positional-cli-detector`, `validate-cli-examples`) currently treat positional syntax as INVALID — both flip to parsing the new grammar in P4.
7. **BLOCKER (found 2026-07-13), now RULED: the CLI contract is options-only and HARD-THROWS
on the first positional.** `walkContractCommands()` (`packages/cli/scripts/lib/command-tree-lib.ts:270-279`), the shared walker behind the contract generator, the plane gate and the plane-coverage test, raises on any command that registers a positional, because every contract consumer (web console, `--proxy` thin client, executor) serialises a command as flags alone. Today's CLI
has ZERO positionals, so the first leaf P4 converts takes down `check:ci-cli-contract`, `check:ci-command-planes` and `plane-coverage.test.ts` at once. **OPERATOR RULING R-P4-1: BUILD IT. P4's first deliverable is the ref concept, not a rename.** And it is more than serialisation: the console binds its resource pickers AND its computed action-bar buttons to
`machineOption`/`repoOption`, i.e. to `--name` and `--machine` — the exact flags item 1 and 06 §6.2 delete. Emit positionals without moving those bindings onto the ref and you ship a CLI that works and a GUI that quietly empties (`ActionBar.tsx`: *"There is no array of command names in this file, and there must never be"*). The full deliverable, the five modules, and the acceptance
test (a positional leaf that walks the contract, crosses the `--proxy` wire, and renders as a resource picker with `check:ci-console-coverage` green) are in spec/03 §2.0.

## 7. CLI conventions (review round 2, adopted)

1. **add vs create is a RULE, not an accident (R2-F18)**: `add`/`remove` = register/
deregister something that already exists (machines, providers); `create`/`delete` = make/destroy the thing itself (repos, datastores, clusters). One sentence in the help root; kubectl lacks this distinction and suffers for it.
2. **Confirmation flags standardized (R2-F18)**: `-y/--yes` = skip confirmation,
everywhere. `--force`/`--discard` = "accept data loss", exclusively. One flag never carries both meanings (kubectl's `--force` regret).
3. **Scripting contract is a P0 deliverable (R2-F15)**: documented distinct exit codes for
health-gate failure vs infrastructure failure vs ambiguity refusal (precedent: exit 10 = LICENSE_REQUIRED); a per-verb idempotency table (`datastore attach` when already attached = success; `create` on existing = error; `backup run` while running = error with the running id); every new verb goes through `outputService.print` and supports `-o json`.
4. **Verb-semantics notes (R2-F13/F20)**: `repo commit` = moment + ref metadata,
`datastore/cluster snapshot` = raw moment — the split is documented, not papered over. `repo migrate`/`cluster migrate` disclose WHICH transport will run (in-Ceph zero-copy remap vs cross-site copy pipeline) in status/rehearse output BEFORE cutover. `resize` (offline, grow+shrink) vs `expand` (online, grow-only) distinction stated in help text — deliberately not merged.
5. **`backup restore` vs `repo promote` boundary (R2-F16)**: restore materializes a pushed/
backup artifact into a live repo name (placement stated at restore time); promote swaps a validated FORK into production. Restore never promotes; promote never fetches.
6. **Lifecycle is mechanism, not commands**: the node graceful shutdown/boot machinery
(02 §3) adds ZERO verbs — systemd units trigger it, the reconcile timer converges it, and the only visible piece is a policy flag (`datastore attach --no-auto`, mirroring the docker world's autostart toggle). Planned relocation is the existing `datastore attach --to`; permanent removal is `cluster evict`; pod-level drains belong to kubectl via `cluster kubeconfig`. No `machine
maintenance`/`node drain` verbs: forgettable manual steps are exactly what the mechanism exists to remove.
7. **Every move is an implicit plane re-declaration (2026-07-13).** A command's execution
plane (`machine` | `config` | `other`, i.e. where its code RUNS) is a pure function of its PATH STRING: a longest-prefix lookup in the hand-maintained `COMMAND_PLANES` table (`packages/cli/src/config/command-planes.ts:42-163`), where a domain entry is the default and everything else is an exception. The plane system will never block a move, and it will never follow the verb either:
a moved verb silently adopts its new domain's default. Because the contract turns `plane === 'machine'` into `proxyCapable`, a move into a machine-default noun can silently make a local read remotely executable against the WRONG config. **Plane classification is therefore a first-class per-leaf deliverable of the reshape, reviewed leaf by leaf, not a regeneration afterthought.**
The gates catch only the loud half. Full mechanism, both worked hazard cases and the review rule: spec/03 §4.9.
8. **`--detach` had three meanings, two of them flags (2026-07-13). RULED.**
`repo up --detach` / `repo fork --detach` meant "return once containers start, health checks continue" (renet `repository_up.go:30`); a detached JOB means "the whole operation runs under transient systemd and survives SSH loss"; `datastore detach` means "unmount a datastore". The third is a verb on a noun and is tolerable (docker and kubectl live with the same overload). The first
two were flags on the SAME commands and directly violated principle 2. **OPERATOR RULING R-P4-2v2 (twice-ruled, merged): the health-check flag is renamed `--no-wait`** (which is what it always meant) **and the job producer is the GLOBAL `--background`/`-b`** — so after P4 the word "detach" survives only as the `datastore detach` verb. The parallel detached-jobs session settled the
name: Commander resolves a root-level and a subcommand flag of the same name BY POSITION, so reusing `--detach` for jobs would make `rdc --detach repo up` and `rdc repo up --detach` silently mean different things. ⚠ This **REOPENS AND SUPERSEDES spec/03 U6**, which explicitly kept `--detach` on `repo fork`; the reversal is deliberate, and its reason is that when U6 was written the
`job` noun did not exist, so there was no collision to see.

## 8. Regeneration obligations (part of the reshape's definition of done)

- cli-docs are GENERATED — never hand-edit; regenerate after the tree changes.
- rdc skill reference regenerates via rdc.sh's generate-skill-reference step.
- `scripts/gen/validate-cli-examples.ts` validates every `rdc ...` snippet in docs/CLAUDE.md/
skills against the live tree — all documented snippets must be updated in the same phase.
- Command metadata (`command-metadata.ts`): re-annotate grandGuard/agentBlocked per verb.
- CLI i18n: en strings for every new/renamed command; 12 locales re-naturalized via the
i18n pipeline (Sonnet; ledger-driven).
- Renet functions renamed/added/deleted → `renet functions generate-types --output
packages/shared/src/renet-contract/data`; every generated function name must appear in packages/e2e-tests sources or `check:ci-e2e-coverage` fails.
- **MCP alignment gate (P4 closing step)**: the existing `mcp-coverage.test.ts`
(`packages/cli/src/commands/mcp/__tests__/`) is registry-keyed and misses unregistered leaves — verified 2026-07-10: a tree-walking version found **56 drifted commands** with neither `mcp` nor `mcpExcludeReason`. Confirmed still true 2026-07-13 and now worse: it iterates `COMMAND_REGISTRY` (13 domains) while the live tree has 16, so the `job`, `cluster`, `credits` and `serve`
domains are not checked for MCP coverage AT ALL, which is how `serve` and `config rotate-cek` reached main with no `COMMAND_METADATA` entry of any kind. After the reshape lands, apply the parked patch (strengthened tree-walk test + a starter classification; session scratchpad `parked/mcp-coverage-gate.patch`) and classify every leaf of the NEW tree. Deliberately deferred to
post-reshape (user decision): classifying the old tree first would be throwaway work. The test runs under `check:test-cli`, already in the `npm run ci` chain — no new CI wiring needed.

**Five artifacts and gates created after this list was written (2026-07-13).** They are now the heaviest part of the reshape's definition of done. Exact commands and the per-leaf checklist are spec/03 §8; the short version:

- `packages/cli/scripts/command-tree.json`: committed, regenerated by
`npm run export:command-tree -w @rediacc/cli`.
- The **generated CLI contract** (`packages/shared/src/cli-contract/data/`:
`contract.generated.ts` + `contract.json` + **13 per-locale i18n bundles**), regenerated by `npm run generate:cli-contract -w @rediacc/cli`. Gated by `check:ci-cli-contract`, which is a regenerate-and-diff, not a hash: ANY rename, move, added flag or changed help string turns it red. This contract drives the web console, the `--proxy` thin client and the executor, so a stale one
means those three disagree with the CLI they are driving.
- `packages/cli/src/config/command-planes.ts`: every new, renamed or moved leaf needs a
plane. Gated twice (`check:ci-command-planes` + `plane-coverage.test.ts`, which also fails on STALE entries, so every rename strands one).
- `DOMAIN_MODULES` in `packages/cli/scripts/check-command-planes.ts:48`: **a new
top-level noun with no entry HARD-FAILS the gate.** The reshape introduces `backup`, so it must register `commands/backup.ts` there.
- `PROXY_EXCLUSIONS` in `packages/cli/scripts/generate-cli-contract.ts:61`: the
machine-plane commands a remote executor must never run for the caller, keyed by command path. Every rename silently breaks a key, and every new machine-plane leaf needs a proxy verdict plus a user-facing refusal reason.

**Two more systems, found 2026-07-13, that no version of this list has ever named.** Both are keyed by the command path, like everything else, and between them they carry the reshape's worst failure modes. Full statements: spec/03 §4.11 and §2.0.

- ⚠ **The PERMISSION-POLICY globs** (`packages/shared/src/policy/`, `services/serve/policy.ts`,
the console's `PolicyRuleEditor`). Org policy documents allow and deny commands by **glob on the path string** (`"repo *"`, `"repo delete"`), live inside the encrypted config, and are evaluated by both the executor and the console. P4 renames every path. A stale `allow` fails CLOSED (safe, loud). **A stale `deny` FAILS OPEN**: `deny: ["repo takeover"]` silently stops denying the
moment the leaf becomes `repo promote`. It is the only classification system in the tree whose staleness *grants* a permission that was explicitly withheld, and it has no gate. P4 re-keys every glob AND builds the gate (a `deny` glob matching no live command is a hard failure, not a warning).
- **The console's REF BINDINGS.** Resource pages compute their action buttons from the
contract (`ActionBar.tsx`: *"There is no array of command names in this file, and there must never be"*), binding through `machineOption`/`repoOption` — the flags this reshape deletes. The bindings must move onto the positional ref in the same change, or the pages render empty while every gate stays green.

## 9. The `job` noun (built 2026-07-12, unmapped by this file)

`rdc job {list,status,logs,cancel,gc}` (`packages/cli/src/commands/job.ts`) manages renet's detached-job spool: work runs under a transient systemd unit on the machine, so it survives a dropped SSH channel. Every verb requires `-m/--machine`; `status`, `logs` and `cancel` also require `--id`. It exposes no `start` and no `run`.

**Keep it as a noun.** Tested against this file's principles: it is a real addressable resource on the machine (an id, a state machine, logs, a lifecycle), and folding `job list` into `machine jobs` would put one resource's CRUD on another resource's noun, which is precisely what the reshape is undoing everywhere else (`config machine *` to `machine *`, `machine backup *` to
`backup *`). Principle 3 decides it. The noun deliberately has no create verb, which is correct: a job is born as a side effect of another verb.

**But nothing can fill the spool.** The producer, `LocalExecutorService.tryDetachedExecution()`, returns `null` immediately unless `options.detached` is set, and **no CLI command sets it** (`packages/cli/src/services/executor/local-executor.ts:1236`; the comment at :1225 says so outright, and a grep across `commands/` and `services/serve/` confirms no caller passes it).

**OPERATOR RULING R-P4-2v2 (twice-ruled, MERGED): a job is EXECUTOR-BORN, plus a global `--background`/`-b`.** The operator ruled this in two sessions (this suite's pass chose a per-verb `--detach`; the parallel detached-jobs pass, better-informed on the Commander positional-resolution hazard, chose a global `--background` with fire-and-forget semantics) and confirmed the merge on
2026-07-13. Full contract and the verified findings behind it: spec/03 §5.13 and `~/.claude/projects/-home-muhammed-monorepo-console/reports/handoff-detached-jobs.md`.

1. **The executor births jobs by itself, and keeps following.** When a *detachable* command
arrives through `rdc serve` (from the web console or a `--proxy` thin client), the dispatch layer sets `ExecuteOptions.detached`. This is structural, not a convenience: the container tier is a warm Cloudflare Container that **sleeps after 2 to 5 minutes idle**, and you cannot know in advance which `repo up` takes 3 seconds and which takes 40 minutes. Client disconnect = detach, not
cancel. The console's Jobs surface already handles the `kind:'job'` wire line that nothing emits yet.
2. **Direct CLI stays synchronous; the global `--background`/`-b` is fire-and-forget**: start
the job, print its id and a resume hint, exit 0. Watch later with `rdc job logs`. Needs a no-follow mode that does not exist yet (today's detached path always tails to completion).

`rdc job start -- <cmd>` was **rejected**: it re-creates the `run` escape hatch and defeats typed commands. The flag collision is resolved in §7.8 (`--no-wait`; "detach" leaves the flag vocabulary entirely).

**Scope warning for P4:** the flag is the easy half. Before anything sets `detached`, two verified silent-corruption bugs must land — the detached path discards stdout (breaking every `parseCapturedJson` caller; the same fix repairs the ALREADY-BROKEN `--proxy cluster fork`, bug #31) and bypasses license recovery + identity refresh. Then the dead reattach half (`kind:'job'`
emission, the `jobEvents` route, exactly-once line ordinals) makes the console's Jobs page real. Contract: spec/03 §5.13.
