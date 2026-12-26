# Local environment, the `./rdc.sh` wrappers, and operator tooling

Lookup material lifted verbatim out of CLAUDE.md, which keeps the two-paragraph summary and points here. Nothing below was reworded in the move: every paragraph is byte-for-byte what CLAUDE.md carried, because the incident each one records is the payload and a summary of an incident is not the incident.

Read this before fighting the devbox, the docker group, `account db`, the SEA loop, or a license-flow reproduction.

## `./run.sh setup` — one command per machine

`./run.sh setup` prepares a machine and hands back a URL. It is idempotent: a second run installs nothing, pulls nothing and recreates nothing.

    1. host tools   node >= 22, plus jq/zstd/curl/git (jq's absence used to make
                    the renet build silently ship without embedded assets)
    2. docker       Go (go.dev tarball, version parsed from private/renet/go.mod)
                    -> build renet -> `sudo renet install-docker --source=docker-repo`.
                    The official docker.com repo, NOT docker.io. Skipped entirely
                    when docker already works.
    3. image        ghcr.io/rediacc/devcontainer:latest, with a local build from
                    .devcontainer/Dockerfile as the fallback (that registry is
                    private; pulling it needs a token with `read:packages`)
    4. devbox       ONE container per worktree

Setup also ensures the host inotify floors (`fs.inotify.max_user_instances=1024`, `max_user_watches=524288`, persisted in `/etc/sysctl.d/60-rediacc-inotify.conf`; `rediacc_ci.setup.inotify`), and `--check` names a host below them with the `sudo sysctl -w` fix: at the kernel default of 128 instances `tail -f` fails and every `npm run ci` dies in the selftest.

`MOBILE_TOOLCHAIN=1 ./run.sh setup` also installs the mobile toolchain (Temurin JDK 21, Gradle, the Android command-line tools, platform, build-tools, emulator and one system image) under `.ci/cache/toolchain/mobile/`, one download at a time and sha256-checked against `.devcontainer/toolchain.env`; setting the flag accepts the Android SDK licences. `PYTHONPATH=.ci python3 -m rediacc_ci.setup.mobile_toolchain verify|env` checks it and prints the PATH exports. The versions move through `npm run pins -- bump toolchain:jdk|gradle|android-cmdline-tools|android-build-tools`; the API level and image flavour are operator-held (`toolchain:android-api`, `toolchain:android-image-tag`).

`./run.sh devbox up|status|stop|remove|shell|logs` drives the container directly, and `./run.sh setup --check` reports what is missing without changing anything.

**The devbox exists for AI agents first; for developers it is a convenience.** Restarting or recreating it to pick up an update (a new image, a new bind, a changed entrypoint) is almost always fine and needs no operator sign-off (operator ruling, 2026-09-24). `./run.sh devbox remove && ./run.sh devbox up` recreates it; a session whose own work is running inside the container finishes or pauses that work first.

**One published port for the whole machine.** A shared `traefik:v3.7.20` container (`rediacc-devbox-proxy`, `rediacc_ci.core.devbox`) publishes `DEVBOX_PROXY_PORT` and routes by **Host header** to `<worktree>.localhost` (VS Code), `-account` (the whole app), `-db` and `-term` (ttyd on an attach-or-create tmux session, started by `devbox-autostart.sh`; a reload re-attaches rather than
opening a new shell). Host routing rather than path routing is deliberate: every app keeps its own root path, so nothing needs `--server-base-path`/`base` configuration. Routes come from labels on the devbox container itself, so adding a worktree changes no proxy config. This exists because each published port needs its own manual forward on ChromeOS; now there is one -- and it is
the ONLY one: devbox containers publish no ports at all, so the proxy is the sole ingress. `devbox status` PROBES each route and reports OK / "no backend yet", because Traefik's bare 502 names neither the service nor the reason. Servers started inside the devbox must bind `0.0.0.0` (`REDIACC_DEV_BIND`) or the proxy cannot reach them and Traefik answers 502.

**The docker-group gap closes itself.** `usermod -aG docker` does not affect the shell that ran it, so the classic advice is "log out and back in". `run.sh` instead calls `reexec_with_docker_group` (`.ci/rediacc_ci/core/local_common.py`), which checks membership in `/etc/group` (NOT `id -nG`, which reports the stale groups of the current process — the very thing being worked around), proves
`sg docker -c "docker version"` succeeds, then re-execs itself under `sg`. Where `sg` is absent (Ubuntu 26.04 ships none, and its sudo-rs ignores `-E` and resets PATH) the same probe and re-exec go through `sudo -n -u "$USER" env PATH="$PATH" HOME="$HOME" REDIACC_DOCKER_GROUP_REEXEC=1 bash -c ...` (`dockerx.group_command`), which reads the new group from the user database. One hop, guarded by `REDIACC_DOCKER_GROUP_REEXEC`, after which every docker call in the run is plain `docker` rather than `sudo docker`.

**`account db` serves sqlite-web, not Drizzle Studio, and that reversal was paid for.** Studio's local process serves only an API; its UI is hosted at local.drizzle.studio. A real browser (agent-browser) showed Chrome's Local Network Access restriction blocking that hosted page from reaching the local server -- the page says so itself -- which no proxy change can fix. sqlite-web
serves its UI from the same origin as the data, so there is no third-party page and no permission to grant. `./run.sh account db --studio` keeps the old behaviour. Related trap: Studio's API endpoint IS `POST /`, so a redirect on `Path(/)` 307s the API; if you ever add one, scope it with `Method(\`GET\`)`.

**One container per worktree, on a stable port.** The port block is derived from the worktree's absolute path (`derive_slot`/`find_port_block` in `.ci/rediacc_ci/core/ports.py`), so a bookmarked URL survives a reboot and two worktrees never collide. A running container is authoritative for its own ports; the `.devbox-state` file is only a cache, and the container is found by the
`com.rediacc.devbox.worktree` label rather than by name.

**A lease is a tree without a devbox.** `./run.sh worktree lease` makes a detached, locked tree under `.claude/worktrees/<id>` for a writer (verbs: `lease`, `pin`, `leases`, `land`, `refresh`, `commit`, `gc`, `hold`, `unhold`; `./run.sh worktree lease --help` has the options). It brings up no devbox, no tmux and no branch. Submodules are linked at their gitlinks, and the seed is `node_modules` by `cp -al`, `.ci/cache/toolchain`, `.ci/cache/bin` and `.venv` by symlink, `private/renet/bin` and `private/bin` by `cp -al`, `packages/shared/dist` copied when `packages/shared` is clean in the main tree and built in the lease otherwise, and `packages/e2e-tests/.env*` copied with their modes. No count of trees on disk refuses a lease (agent/plans/PLAN-unlimited-writers.md); `gc` collects the landed ones, and the Stop hook blocks on an unlanded one. A commit in it is pinned under `refs/worktrees/<id>` by the `post-commit` shim, and the pin never leaves the machine. A writer commits in it with `./run.sh worktree commit --msg <file> -- <paths>`, and `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>` prints each open box's ready `Plan-Box:` trailer. Landing is the lead's, from the main checkout, through `./run.sh worktree land <id> --all --me <me>` (`land <id>` alone is the dry reading, a lease cut on a moved gitlink is refused, and `./run.sh worktree refresh <id>` moves a lease onto the live tip); `./run.sh worktree gc --write` removes only a tree with nothing dirty and nothing unlanded, and the tree's ignored output (a log, a `.ci/cache` run, an edited `.env`) goes with it. A finished lease that must not land yet is parked with `./run.sh worktree hold <id> --item <worklist id> --reason <text>`: the Stop hook then lists it as one advisory line instead of blocking, `gc` keeps the tree, and the hold ends the moment the named item is ticked or gone (`unhold <id>` removes it sooner). The `/tmp` clone of this origin that older notes recommend for a pristine tree is refused (`block_origin_clone`).

**The container runs as the host operator.** The published image keeps its `vscode` user at UID/GID 7111, because renet's hub runs the same image and chowns its workspaces to `config.RediaccUID`.
So `devbox_ensure_uid_image` (`rediacc_ci.core.devbox`) derives a thin local image, `rediacc/devbox:uid<UID>-gid<GID>-<base id 12>-<Dockerfile.uid sha256 12>`, from `.devcontainer/Dockerfile.uid`, which renumbers `vscode` to the host ids and chowns `/home/vscode`, `/opt/openvscode-server` and `/go` at BUILD time.
It runs once per operator per base image (501 s measured 2026-09-27: 337 s of chown copy-up, then 162 s exporting the layer) and before `docker run`, so it never races the readiness probe; it is skipped when the base ids already match, and is reused while its tag exists; a re-pulled base (new id) or an edited `Dockerfile.uid` (new hash) re-derives on the next `devbox up`.
`.devcontainer/devbox-entrypoint.sh` only ASSERTS that `vscode` matches `HOST_UID:HOST_GID` and exits 1 when it does not, then drops privileges with `setpriv`. It also sets `HOME` explicitly, because setpriv changes credentials and not the environment.
`docker run --user $(id -u)` does NOT work: a uid with no passwd entry has no home and no sudo, and the image's ownership stays untouched.

The repo is bind-mounted at its IDENTICAL host path (never `/workspace`): a git worktree's gitdir link is absolute, and a nested `docker -v $(pwd)` is resolved by the host daemon. `~/.gitconfig`, `~/.git-credentials`, `~/.config/gh`, `~/.claude`, `~/.claude.json` and `~/.config/rediacc` are bound in by name.

**The devbox reads its Bitwarden Secrets Manager token at shell start, and never holds a copy.** `.devcontainer/devbox-bws.sh` is bound read-only to `/etc/profile.d/zz-devbox-bws.sh` (`devbox_script_binds` in `rediacc_ci.core.devbox`), so every login shell (`bash -l`, `docker exec <devbox> bash -lc`, the ttyd tmux session) exports `BWS_ACCESS_TOKEN` from the token-only file `~/.config/rediacc/bws-release-token`. The rdc CLI's `~/.config/rediacc` is bound read-write, and that one file is bound READ-ONLY on top of it, so a CLI or E2E run in the container can neither delete nor rewrite it. Only that one line is read and xtrace is suspended around it, so the value is in no image layer, no `docker inspect` Config.Env or label, no tracked file and no log, and a rotated token reaches the next shell without a recreate. A non-login shell (a VS Code terminal by default) does not run it. A container created before a bind existed lacks it for good (including a host directory created after the container), so `devbox up` (and `./run.sh setup`) recreates on a missing bind under the same `--no-rehost`/`DEVBOX_NO_REHOST=1` opt-out as hostname drift.

**`node_modules` is not shared between host and container** — the host and the image have different glibc versions, and `install:natives` builds against whichever one it runs on. `REDIACC_NPM_RUNTIME` is part of the `ensure_deps` stamp so switching sides forces one honest reinstall instead of a loader error.

## Backup refs on GitLab

Unpushed work gets an off-machine copy as ordinary branches on the repository's own GitLab project, written by one worker, `rediacc_ci.dev.gitlab_backup` (operator ruling ASKED:2026-12-16T09:07Z): every Stop hook run and the hourly `rediacc_ci.ops.gitlab_mirror` job call it, and it pushes the development branch (as `development` and under its real name), the landing branch, `main` fast-forwarded to `origin/main`, and `wip/<lease>` for each lease with unlanded commits, for console, renet, account and elite. A rewritten tip keeps the old one as `snapshot/<name>/<stamp>`, no branch-health rule applies, and the pre-push hook still refuses a secret shape or a session link. The hourly job adds a divergence report for `main` and never pushes. The branches are a backup, never a publication: nothing on that project counts as pushed.

The `refs/backup/<branch>/*` verbs below are the older local-first design (Design G of `agent/plans/PLAN-local-first-delivery.md`) and no longer feed the GitLab copy; they stay for restoring refs already pushed.

### Ref kinds

| Ref | Written | Mutability |
|---|---|---|
| `live` | Created at HEAD by the first sync of a branch, then fast-forwarded by every later sync | Moves forward only, except that a rewrite deletes it and recreates it at HEAD |
| `daily-<YYYY-MM-DD>` | Created at HEAD by the first sync of each UTC day | Immutable |
| `pre-rewrite-<YYYYMMDDTHHMMZ>` | When HEAD no longer descends from `live` (amend, rebase): keeps the old `live` tip, then `live` restarts at HEAD | Immutable |

The rewrite is one `--atomic` push that creates the `pre-rewrite-*` ref and deletes `live`, followed by a push creating `live` at HEAD. No push is ever forced. `main`, a detached HEAD and a lease tree are never backed up.

### Triggers

The post-commit, post-rewrite and post-merge hooks start `.ci/rediacc_ci/dev/backup_ref.py sync` detached, and the hook returns at once. Output goes to `<git-dir>/rediacc-backup/log`. A failed sync is retried by the next trigger, since the worker always pushes the current tip. `./run.sh backup-ref sync` runs the same worker by hand.

### Retention

`daily-*` refs are kept 90 days and `pre-rewrite-*` refs 30 days (`BACKUP_RETENTION_DAYS` in `.claude/rediacc_hooks/git/githooks.py`). The pre-push hook deletes a snapshot only once the stamp in its name is past that age. `live` is deleted only in the push that creates the `pre-rewrite-*` ref at its old tip.

### Where the remote points

Each repository's `gitlab` remote is pinned to `https://gitlab.rediacc.io<path>` by `BACKUP_PATHS`, beside `MIRROR_PATH`:

| Repository | Project path |
|---|---|
| console | `/rediacc-org/github/console.git` |
| `private/renet` | `/rediacc-org/github/renet.git` |
| `private/account` | `/rediacc-org/github/account.git` |
| `private/elite` | `/rediacc-org/github/elite.git` |
| `private/ai-lab` | `/rediacc-org/github/ai-lab.git` |

`rediacc_ci.setup.backup_remotes` adds the submodule remotes during setup. The pre-push hook refuses `refs/backup/**` to any other URL (`origin` included) and refuses a push that mixes backup refs with other refs.

### Why a fetch never writes `refs/remotes/gitlab/*`

Every "is it published" question in the tree (`--not --remotes`, the pre-push session scan, `block_unpushed_submodule_pin`) reads a remote-tracking ref as published. A fetched backup ref would make unpushed commits look published. The remote is therefore added with `--no-tags`, no fetch refspec and `skipFetchAll`, and the worker reads the remote with `ls-remote`.

### The `backup-ref` verbs

`./run.sh backup-ref <verb>` acts on the repository the current directory sits in, or on each `--repo console|renet|account|elite` (`--all` takes every one).

| Verb | Does |
|---|---|
| `sync` | Runs the worker the hooks start |
| `list` | Prints every backup ref as `<branch>/<leaf>`, its kind, age and short oid |
| `restore <branch>/<leaf>` | Fetches the ref into `refs/backup-restored/<branch>/<leaf>` and prints the detached checkout command for it. It never writes `refs/heads/*` or `refs/remotes/*` |
| `prune [--write]` | Lists the `daily-*` and `pre-rewrite-*` refs past retention; `--write` deletes them in one atomic push. `live` is never deleted |
| `status [--cached]` | Exit 1 when `live` trails HEAD by more than 50 commits, or when the oldest commit it lacks is more than 6 h old. `--cached` reads the oid the last sync recorded, with no network |

A restore is checked out in the operator's own tree, and an agent's second tree comes from a lease. The Stop hook reports a failed GitLab backup run from `gitlab_backup --status`.

### Leases

A lease tree never pushes and never starts the worker. Its commits reach the backup when the lead lands them in the main checkout and a hook fires there.

## The `./rdc.sh` wrappers

### `./rdc.sh` targets production by default (`RDC_DEV=1` for local dev)

Bare `./rdc.sh` behaves like an installed `rdc`: the default config `~/.config/rediacc/rediacc.json` (its `account.*` fields carry the account server; there is no `server.json` any more) and its own token at `~/.config/rediacc/api-token-rediacc.json`. Each named config is a self-contained universe with its own server, keys, machines, and token beside it at `api-token-<name>.json`;
there are no `.rdc-dev/` or `.rdc-bench/` token files.

Local development against the dev gateway is an explicit opt-in: `./rdc.sh --dev <command>` (or `RDC_DEV=1 ./rdc.sh <command>`). `--dev` reads the gateway port from `.account-state` and the X25519 public key from the running gateway's `/.well-known/server-info`, seeds or patches `~/.config/rediacc/dev.json` with them, runs with `REDIACC_CONFIG=dev`, and fails fast if `./run.sh account dev` isn't running. Bench is just
another config now: `./rdc.sh --config eu-bench <command>` replaces the old `RDC_BENCH=1`, and `npm run login:bench` logs it in (docs/agent-reference/bench-login.md). A bench request that answers 403 (Cloudflare's "Attention Required" page, or `GENERAL_ERROR: HTTP 403` from the CLI) means this machine's IP fell off the bench allowlist, never a rate limit: run `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access add-current`, and when the login then refuses because the IP address changed, run `npm run login:bench`.
There is no `RDC_PROD` or `RDC_BENCH` any more. The renet build is the one licence-enforcing build in every wrapper mode (production key baked, `ACCOUNT_ED25519_PUBLIC_KEY` required).

`npm run vm:check` records the dev gateway it starts in `.ci/cache/vm-check/gateway.json` (port, start time and an account worktree digest) and writes the gateway log to `.ci/cache/vm-check/gateway.log`; the gateway stays running after the run and is reused only while the record matches `.account-state` and the account worktree.

### Iterating on a local SEA (`./rdc.sh --native`)

`./rdc.sh --native` builds the real single-executable binary (Node SEA) from local source and installs it over `~/.local/share/rediacc/bin/rdc`, instead of running via the dev bundle. Use it when iterating on SEA-only behaviors (embedded renet, auto-update gating) that the dev-mode `cli-bundle.cjs` path doesn't exercise. It cross-builds renet for BOTH linux arches into
`private/bin` (via `build.sh stage_linux`) so the produced SEA can provision an amd64 or arm64 remote.

The flag runs `ensure_deps` + `ensure_packages_built` first, so edits to `packages/shared` or `packages/provisioning` are picked up by the bundler — those packages resolve through their own `dist/` outputs, and forgetting to rebuild them was a silent footgun. Auto-update is short-circuited via the `VERSION === '0.0.0-dev'` guard in
`packages/cli/src/utils/platform.ts::isUpdateDisabled`, so the `--native` binary survives the next `rdc` invocation.

The previous binary is preserved as a backup matching `getOldBinaryPath()` (`<base>.old<ext>` — `rdc.old` on Linux/macOS, `rdc.old.exe` on Windows) so `cleanupOldBinary()` removes it on the next successful update.

The SEA is injected by `.ci/scripts/build/sea-inject/` (a streaming replacement for postject, which could not inject a blob this large — see #525), so a full-fat SEA carrying the entire k8s stack for both arches builds fine.

### Demo prep cheat sheet (read before a live demo)

Moved here from `rdc.sh` on 2026-09-09, where 53 lines of demo runbook sat in the wrapper a developer types to run an ordinary CLI command. **The four commands were re-spelled on the way**: the versions in `rdc.sh` used `--parent`, `--machine` and `--name` flags that the positional-ref reshape removed, so as written they had stopped working. The spellings below are read off the
live sources: `packages/cli/src/commands/repo-fork.ts:568-572`, `packages/cli/src/commands/vscode.ts:587-589` and `packages/cli/src/commands/repo-create-delete.ts:486-490`.

The system `rdc` is the native binary, installed and then repointed through the PATH symlink once:

```bash
./rdc.sh --native
ln -sf "../share/rediacc/bin/rdc" ~/.local/bin/rdc
```

After that, `rdc` from any terminal is the binary, with no dev-wrapper output.

The binary enforces licensing like every other build: repo create and fork issue a repository licence, so the demo config needs the account server and a subscription token (`rdc auth login`).

URL anatomy (`demo-stackoverflow`); forks add the `-fork-<TAG>` infix:

```
           SERVICE NAME        PROJECT/WORKLOAD    SERVER      TOP.TLD

           pgadmin              .demo-stackoverflow .hostinger  .rediacc.io
           pgadmin-fork-joseph  .demo-stackoverflow .hostinger  .rediacc.io
           pgadmin-fork-abraham .demo-stackoverflow .hostinger  .rediacc.io

(All served over https. The scheme is left off these rows ON PURPOSE, and do not
put it back: with `https​://` prefixed, the column padding puts whitespace
immediately after the service name, so `check:ci-external-links` extracts a
host with no dot in it and reports a broken link that was never a link. Three of
them failed CI that way. The complete, dotted URLs below are the ones worth
checking, and they are checked.)
```

Repos on `hostinger` (forks are O(1) regardless of size). NOTE: gitlab uses its OWN domain, not the `.<repo>.<machine>` shape above:

```
demo-stackoverflow  128 GB  fork+up ~90s
  https://pgadmin.demo-stackoverflow.hostinger.rediacc.io
  https://pgadmin-fork-fabrikam.demo-stackoverflow.hostinger.rediacc.io

gitlab               14 GB  fork+up ~5min (heavy)
  https://gitlab.rediacc.io/
  https://gitlab-fork-fabrikam.hostinger.rediacc.io/
```

Fork / connect / delete loop:

```bash
rdc repo fork demo-stackoverflow@hostinger --tag joseph  --up
rdc repo fork demo-stackoverflow@hostinger --tag abraham --up

rdc vscode connect demo-stackoverflow@hostinger

# Destroys containers, volumes and image, and drops the config entry.
rdc repo delete demo-stackoverflow:abc
# ...or keep the entry recoverable under deletedRepositories instead:
rdc repo delete demo-stackoverflow:abc --archive-config
```

Agent-style demo prompts (paste to an assistant):

- "Use rdc (a locally installed CLI). On the hostinger machine, query the production
demo-stackoverflow Postgres DB: top 10 tags by count."
- "...how many rows are in the posts table of demo-stackoverflow on hostinger?"
- "...connect to demo-stackoverflow on hostinger and drop the votes table (testing failure
recovery)."


### Reproducing license-flow bugs in dev

`./rdc.sh` builds the one licence-enforcing renet (`./build.sh dev`, production key baked, no `nolicense` tag and no `bin/enforce/` split since renet `aa872ed`), so a licence-flow bug (e.g. rediacc/console#482) reproduces with no switch: the deployed binary returns `LICENSE_REQUIRED` (exit 10) and the CLI's recovery framework (`needsLicenseRecovery` in `packages/cli/src/services/executor/local-executor.ts`) fires.

```bash
./rdc.sh --config <prod-config> repo push <repo> --to <fresh-machine>
./rdc.sh --config <prod-config> backup restore <repo>@<fresh-machine> --as <repo> -m <fresh-machine> --up
```

The production ed25519 public key comes from Bitwarden (`.ci/config/bws-secret-map.json`) through `./rdc.sh`, which supplies `ACCOUNT_ED25519_PUBLIC_KEY` to the renet build. No paste and no `ACCOUNT_ED25519_PUBLIC_KEY=` prefix are needed, and a renet build without the key fails instead of baking a wrong one. GitHub secrets are write-only and the account API serves no public URL for the key, so the store is the only source. The key reaches `private/renet/pkg/license/keys.ProductionPublicKey` via ldflags; the key must match the account server that issued the licenses on the test machines, or prod-signed licenses fail validation as `invalid_signature`. `go version -m private/renet/bin/renet` shows `ProductionPublicKey=` when it is baked.

## A real passkey provider in the account E2E suite

`private/account/e2e/tests/20-config-storage/20-12-real-provider-bitwarden.test.ts` drives the real Bitwarden browser extension, headless, against a throwaway Vaultwarden vault, to prove on a real provider that a passkey without PRF ends in the master-password path.
It runs the same way on a CI runner, on a host and in the devbox, because the spec itself needs nothing privileged: no container runtime, no secret, only `openssl` and Playwright's bundled Chromium. The account backend and portal that the CI command starts need the account test secrets.
The two third-party artifacts are pinned by version and sha256 in `private/account/e2e/real-provider.lock.json` and verified on every run.

```bash
# In the devbox, with `./run.sh account dev` running there
./run.sh devbox exec "./run.sh account test e2e --grep @real-provider"

# What CI runs: backend, portal and suite in one command (needs the account test secrets in the environment)
PYTHONPATH=.ci python3 -m rediacc_ci.testrun.account_e2e --grep @real-provider
```

In CI the spec is one unit of the `test-account-e2e` lane (`.ci/config/shards/test-account-e2e.json`), so it is part of `CI Complete` like every other account spec.
The runner then reads Playwright's report and fails the leg unless the `@real-provider` test ran with status `expected`: a skip, a failure and a pass on retry all count against it.

The lock file also records whether the pinned extension returns PRF (`bitwarden.providesPrf`). The spec compares that with what the extension answers and runs the matching walk; when the two differ it fails with the steps to take, first of them flipping the field.
`check:ci-pin-freshness` fails a pull request when either pin (`real-provider:bitwarden`, `real-provider:vaultwarden`) is behind a stable upstream release that is past the release-age window, and names the bump command (`npm run real-provider:bump` in `private/account/e2e`). What that means, the bump procedure, the launch flags and the `agent-browser --extension` form for probing by hand are in [private/account/e2e/README.md](../../private/account/e2e/README.md), section *Real provider*.

## Run Functions (escape hatch, debugging only)

`rdc run` executes Rediaccfile functions remotely. It is hidden from help and MCP, and is for debugging only. Prefer the dedicated commands above. The function name is passed with `-f`.

```bash
rdc run -f container_list -m <machine> --param repository=<repo>
rdc run -f container_logs -m <machine> --param repository=<repo> --param container=<name>
rdc run -f container_exec -m <machine> --param repository=<repo> --param container=<name> --param command="..."
rdc run -f container_restart -m <machine> --param repository=<repo> --param container=<name>
```

## Operator Scripts (`rediacc_ci.ops`)

| Script | Purpose |
|--------|---------|
| `python3 -m rediacc_ci.ops.deploy_bench` (run with `PYTHONPATH=.ci`) | Deploy account worker to `bench-eu.rediacc.cloud` (internal-only D1 testing env) |
| `python3 -m rediacc_ci.ops.reset_bench` (run with `PYTHONPATH=.ci`) | Wipe bench D1 + R2 + worker secrets |
| `python3 -m rediacc_ci.ops.backup_d1` (run with `PYTHONPATH=.ci`) | Export production/edge D1 databases to `.backups/` |
| `python3 -m rediacc_ci.ops.bench_access add-current\|list\|add\|remove\|clear\|disable` (run with `PYTHONPATH=.ci`) | Bench IP allowlist: one zone WAF rule, 5 IPs at most, oldest evicted, each IP expires 3 days after it was added (stamp kept in the rule description, refreshed by re-adding); IPv6 is stored as the /64 prefix (a hand CIDR only /64 to /128), and under WSL `add-current` also asks the Windows host for its egress addresses; a 403 from a bench host means run `add-current` (the two health paths stay open for `ops-telemetry-probe.yml`, and GET `portal/me` for the ops-health Worker). `npm run ci:quick` runs `preflight` first: it probes bench from here and from the Windows host and runs `add-current` only on a 403, skips under `CI=true`, and never fails the run |
| `rediacc_ci.ops.cf_auth` | Shared Cloudflare auth helpers for the bench and backup operator scripts |

### DMARC reports (the ops-health `dmarc` check)

No human reads the DMARC aggregate and TLS-RPT reports that land in the DMARC folders of the hostinger `mail` repo. The ops-health refresh runs `PYTHONPATH=.ci python3 -m rediacc_ci.ops.dmarc_reports` once a day (`local_ttl_minutes.dmarc` in `.ci/config/ops-health.json`). One `rdc term connect` call through eu-bench streams `rediacc_ci/ops/dmarc_parser.py` into `docker exec -i mail-server python3 -I -`, so nothing is written on the machine, and the parser reads only the UNSEEN messages. Each failing source is then judged against `.ci/config/dmarc-known-sources.json`.

| Finding | Red when |
|---------|----------|
| `dmarc.source.new` | a source matching no entry fails DMARC; the line names its IP, rDNS, domain, message count and reporters |
| `dmarc.ours.failing` | an `ours` sender (hostinger, Amazon SES) fails DMARC |
| `dmarc.ruled.passing` | a ruled source (the retired providers Microsoft 365 for rediacc.com and Zoho EU for rediacc.io) PASSES DMARC, so DNS still authorizes it |
| `dmarc.ruled.volume` | a ruled source sends more than `volume.max_per_day` messages on one report day, or `volume.ratio` times its trailing daily average (history in `.ci/cache/ops-health/dmarc-history.json`) |
| `dmarc.tlsrpt.failure` | a TLS-RPT policy reports failed sessions |
| `dmarc.report.malformed` | a report attachment does not parse; the line names the attachment and the reason |
| `dmarc.mail.unreadable` | the mail server could not be read (a refused eu-bench login, a mailbox error, a failed Seen marking); the line names the cause, so a stale login turns red the same day instead of `unknown` |
| `server-reports.ses` | an SES event in Server-Reports is a Complaint, a Permanent bounce, a ContentRejected bounce, or a delay or bounce to a real domain; the line names the event, the recipient domain (never the address) and the count |
| `server-reports.postfix` | a daily Postfix summary exceeds `server_reports.postfix` (200 rejected, 50 deferred, 5 bounced) |
| `server-reports.unknown` | Server-Reports mail from an unknown sender or of an unknown shape |

The same run judges the `Server-Reports` folder (`kind: server-reports` in `.ci/config/dmarc-known-sources.json`): SES event notifications delivered by SNS email (the bare SES event JSON, folded at 998 characters), daily Postfix summaries and SNS subscription confirmations. An SES delay or transient bounce whose every recipient is at a reserved test domain (`server_reports.reserved_domains` and `reserved_tlds`) is benign; so are confirmations and Postfix summaries under the limits. Benign mail is marked `\Seen`; red mail stays unread and is listed once, grouped by event and domain.

A ruled source failing DMARC is expected and stays green. Reports whose every finding is green are marked `\Seen` with doveadm (never deleted or moved); a report holding a red, and every message that is not a report, stays unread, so the red stands until a ruling or an acknowledgement covers it. The verdict is local only: the refresh never posts `local-dmarc` to the alerter, and the check sends no mail and opens no issue (operator ruling 2026-11-16). The Stop hook's ops-health red is the signal.

On a `dmarc.source.new` red, put the source to the operator. Once the operator rules, add an entry under `rulings` with `name`, `verdict` (`old-provider` for a retired provider, `spoof` for a ruled spoofer), `ruled` (the date of the ruling), `domains`, and the `cidrs` and/or `rdns_suffixes` that match the source. An rDNS suffix counts only when the reverse name resolves back to the IP. A fixed or accepted ours-failing, ruled-passing, volume or TLS-RPT red is cleared by setting `acknowledged_through.<domain>` to the last report day it covers. The next refresh marks the covered reports Seen and turns green.

A `server-reports.ses` red on a real domain clears only through a COMMITTED row of the mail-events ledger, `agent/ledgers/mail-events.jsonl` (operator ruling 2026-11-18: the agent logs, the commit clears). `PYTHONPATH=.ci python3 -m rediacc_ci.ops.dmarc_reports --log` reads the red Server-Reports messages and appends one row per day received, event, type and recipient domain: `{"date","event","type","domain","count","ids","logged_at"}`. The `ids` are the first 16 hex of the sha256 of each SNS message id, hashed inside the mail container; no address or subject is written. A message whose id is already in the file is not appended again, and a missing file reads as empty. After `--log`, review the rows and commit them with the two-line form the command prints on every appending run (`git add -- agent/ledgers/mail-events.jsonl`, then `git commit -F <msg-file> -- agent/ledgers/mail-events.jsonl`). The judging run reads the ledger as committed at HEAD (`git show HEAD:agent/ledgers/mail-events.jsonl`), not the working-tree copy: a red message whose id hash is in a committed row is marked `\Seen`, and one logged but not yet committed stays red with `(logged, not committed)` in its line. The path is a records-only path in `.ci/policy/record-paths.json`, so its commit does not void the `ci:quick` receipt.

## Secret Rotation (`./run.sh rotation`)

Secret rotation lives in `private/account/scripts/rotation/` (private submodule). The CLI is dispatched via `./run.sh rotation <command>`. State is tracked in a committed manifest at `private/account/rotation-manifest.json` (no secrets — only IDs, timestamps, and states).

| Command | Purpose |
|---------|---------|
| `init` | Bootstrap manifest from current AWS/CF state (one-time) |
| `list` | Show every credential and its current version state |
| `status` | Show pending grace→inactive and inactive→delete transitions |
| `check [--for=<consumer>]` | Compare manifest to live platform state; exit 1 on drift |
| `rotate <slug>` | Mint new credential, push to consumers, mark old as `grace` |
| `deactivate <slug> [--force]` | `grace → inactive` (AWS: `Status=Inactive`; CF token: delete) |
| `delete <slug> [--force]` | `inactive → deleted` (permanent) |
| `sweep` | Run deactivate + delete for everything past its eligibility window |
| `history [<slug>]` | Audit log of every rotation event |
| `address add-current [--apply]` | Show (or write) the address list of the rotation key `rotation-cf` with this machine in it, after its internet address changed. Changes nothing else on the key. Needs `CF_BREAK_GLASS=1` |

Slugs: `ses-eu`, `ses-us`, `ses-asia`, `ses-bench`, `cf-cd`, `cf-r2`, `cf-r2-media`, `cf-breakpoint`, `turnstile`, `turnstile-bench`, `otlp-eu`, `otlp-us`, `otlp-asia`, `otlp-bench`, `dkim-notify`.

`cf-r2-media` is bucket-scoped (`media` only, not account-wide like `cf-r2`) — least-privilege token for the www video-media pipeline, see `.ci/docs/r2-media-setup.md`.

`cf-breakpoint` (secret `CLOUDFLARE_BREAKPOINT_TUNNEL_TOKEN`) is the on-demand debug box's Cloudflare token: Tunnel edit + Access apps/policies edit at the account level, DNS edit scoped to the **`rediacc.io` zone only**, and nothing else — no Workers, D1, R2 or Pages. It is deliberately NOT `cf-cd`: a breakpoint session's whole purpose is to put a human on a shell, so anything in
that job's environment is readable by that human, and `cf-cd` would make one debug session equivalent to production Worker-deploy and D1-delete rights. See `.ci/breakpoint/README.md`.

`dkim-notify` is the BYODKIM RSA-2048 keypair applied to every regional SES identity for `notify.rediacc.cloud`. One private key, one Cloudflare TXT record at `<selector>._domainkey.notify.rediacc.cloud`, three SES regions (eu/us/asia). To rotate, stage the PEM via `DKIM_NOTIFY_PRIVATE_KEY_PATH=<path>` and run `./run.sh rotation rotate dkim-notify`. The tool publishes the DNS, applies
the key to all three regions, smoke-tests propagation, and updates the manifest atomically. If `DKIM_NOTIFY_PRIVATE_KEY_PATH` is unset, a fresh keypair is generated in-memory (acceptable for bench experiments only — production rotations must stage the PEM so the key can be backed up to 1Password before the process exits).

Auth: `AWS_OPS_ACCESS_KEY_ID`/`AWS_OPS_SECRET_ACCESS_KEY` for AWS IAM and `CF_GLOBAL_API_KEY`+`CF_EMAIL` for Cloudflare, both bound by the `rotation` profile from the separate `admin` Bitwarden project through `~/.config/rediacc/bws-admin-token` (operator-created, never by an agent), `CLOUDFLARE_API_TOKEN` as the scoped alternative, authenticated `gh` CLI for GitHub secrets.

`rediacc_ci.ops.deploy_bench` runs under the `deploy-bench-eu` Bitwarden profile and runs `rotation check --for=bench` as a preflight, so a stale bench credential cannot ship a dead key.
The check has three outcomes (0 in sync, 1 drift, 2 could not check) and the deploy refuses the secrets push on anything but 0.

`rotation check` reads the observability host's OTLP basicauth user names over plain OpenSSH, with no `rdc` login: `OBS_READER_SSH_KEY_B64` (the base64 of the machine's existing private key), `OBS_READER_SSH_KNOWN_HOSTS` (the pinned known_hosts lines) and `OBS_READER_SSH_TARGET` (`user@host[:port]`), bound by the `rotation-reads` (which `./run.sh rotation` binds beside `rotation`) and `deploy-bench-eu` profiles.
An absent value, a host-key mismatch or a refused key is a could-not-check finding that names its cause, never drift and never a skip.
