# PLAN: the tutorial recorder licenses its repositories through the local dev gateway and records the real activation

Status: approved -- converted from console#421 on 2026-11-16; redesigned 2026-12-01 to the local dev gateway on the operator ruling "Does it really need bench? rdc.sh ops should already have what we need"
Owner: e0f36861
First-Seen: 2026-11-16
Depends-On: no-dep -- PLAN-free-license.md F1 (skip switch removed) and F5 (FREE offer) are ticked, and PLAN-production-key-only.md's single licensed renet is what the bridge builds; no box here waits on their open live boxes
Priority: P2 -- every tutorial that creates or forks a repository cannot be re-recorded today, so any CLI change that touches those casts leaves them stale; the published casts still show the old bypass output
Concurrency: parallel -- the recorder files are disjoint from every live plan; the re-record box needs the ops VM fleet, so it serialises with other fleet users by the fleet lock, not by plan ownership
Owns: agent/plans/PLAN-tutorial-recorder-licence.md, .ci/media/tutorials.sh, .ci/tutorials/lib/tutorial-licence.sh, packages/www/scripts/validate-tutorial-cast-output.js, packages/www/public/assets/tutorials/*.cast, packages/www/public/assets/tutorials/.recording-hashes, packages/www/src/data/tutorial-timeline/**, packages/www/src/data/tutorial-transcripts/**, docs/design/README.md (one line), docs/design/07-examples-and-ci.md (one line)
Live-Proof: vm -- the recorder runs on the ops VM fleet against the local dev gateway; the regenerated timelines and transcripts are checked by the tutorial gates
Source: https://github.com/rediacc/console/issues/421

## Ask

The issue asked for tutorial casts that show the real `Activating license... / License activated (Xs)` sequence instead of the `REDIACC_SKIP_MACHINE_ACTIVATION=1` bypass. Since then the bypass was removed and renet enforces licensing in every build, so the question changed shape: the recorder now has to obtain a real licence or it cannot record any tutorial that creates or forks a repository. This plan gives the recorder a real subscription token from the local dev gateway, the same source `npm run vm:check` and the drills use, and re-records the affected casts.

## Context (checked 2026-11-16 against the tree)

Items 5-7 describe the bench route the 2026-12-01 redesign dropped, and item 8's hang hypothesis was refuted: the run refused with "Not logged in". Design records the corrections.

1. The bypass is gone: `git grep -n REDIACC_SKIP_MACHINE_ACTIVATION -- ':!agent'` finds only the tombstone entry in `.ci/config/env-manifest.json:1456` (the `shards/tombstone` list) and two stale instructions in `docs/design/README.md:85` and `docs/design/07-examples-and-ci.md:32`, which still tell agents to set it on ops VMs. `isCommunityUsable` no longer exists. The `nolicense` build tag survives only in a drill that builds a pre-isolation renet (`.ci/rediacc_ci/drills/upgrade_converge.py:56-66`) and in a test that refuses it (`.ci/rediacc_ci/tests/test_release_renet_key_gate.py:113`).
2. The tutorial scripts expect a token: `.ci/tutorials/lib/tutorial-licence.sh:20-31` exports `REDIACC_TOKEN` from `REDIACC_TOKEN`, `TUTORIAL_ACCOUNT_TOKEN` or `E2E_ACCOUNT_API_TOKEN`, needs `REDIACC_ACCOUNT_SERVER` beside it, and only WARNS when either is missing ("Every 'rdc repo create' and 'rdc repo fork' will refuse with LICENSE_REQUIRED"). It is sourced by `.ci/tutorials/lib/tutorial-helpers.sh:47-48` and the three stage scripts.
3. The recorder passes neither. `www_tutorials_record` in `.ci/media/tutorials.sh` runs each tutorial on the bridge VM through `_bridge_ssh` with `TUTORIAL_MACHINE_*`, `TUTORIAL_BACKUP_*`, `REDIACC_ALLOW_GRAND_REPO` and `MAX_IDLE_MS` only (`:241-253`). Nothing starts an account backend, opens a tunnel or supplies a server key.
4. The bridge's renet bakes the production licence public key and refuses any other: `.ci/media/bridge.sh:120-140` builds it with `-X ...keys.ProductionPublicKey=$account_key` and runs `rediacc_ci.release.renet_key_gate`, which exits 1 for a binary without the production key.
5. Bench issues licences signed with the production key: bench's account Worker signs through `signer-bench-eu`, whose key is `ACCOUNT_ED25519_PRIVATE_KEY` (`.ci/rediacc_ci/deploy/deploy_signer.py:10`, `:51-52`). A bench licence therefore verifies under the bridge's renet with no build change.
6. A headless bench login exists: `npm run login:bench` (`.ci/rediacc_ci/ops/login_bench.py`) refreshes the bench IP allowlist (`rediacc_ci.ops.bench_access add-current`), logs the `eu-bench` config in with the operator's bench account from the Bitwarden profile, and leaves its token beside that config. Bench blocks every address outside a short WAF list except two health GETs (`.ci/rediacc_ci/ops/bench_access.py` docstring, "WHAT THE RULE BLOCKS").
7. CLI tokens bind to the IP of their first use and a refusal from another IP asks for a TOTP code to move the binding (PLAN-token-ip-rebind.md, ticked). A prompt inside a recording hangs it forever (`.claude/skills/tutorials/SKILL.md:53`), so the bridge must present the same public address the token was bound from, or the token must be first used from the bridge.
8. With no token, the CLI's licence path offers a login or a FREE licence to a human and takes FREE silently only under an agent or `--yes` (`packages/cli/src/services/executor/license-recovery.ts:364`, `isAgentEnvironment` at `packages/cli/src/utils/agent-guard.ts:34-46`). The bridge `rdc` runs under SSH with no agent ancestry, so the expected failure today is a hang at that prompt, not a clean LICENSE_REQUIRED. This is a hypothesis until R1 runs.
9. The published casts still show the bypass shape: `packages/www/public/assets/tutorials/tutorial-create-repo.cast` and `tutorial-branching.cast` print `License activated (0ms)`, last recorded in 062ce6b0a5 (2026-08-20). Fifteen tutorials under `.ci/tutorials/` create or fork a repository.
10. Re-recording changes cast timings, so timelines and transcripts regenerate (`./run.sh www tutorials extract`, `generate`, SKILL.md "The loop"); narration reuse is keyed on `textHash` plus the cached mp3 (`.claude/skills/tutorials/SKILL.md:119`), so unchanged narration needs no GPU run.

## Design

**Decision: a token minted on the local dev gateway, not bench and not FREE** (operator ruling 2026-12-01).
- Local dev gateway (chosen). The dev gateway signs licences with the production keypair (`.ci/rediacc_ci/core/account_lifecycle.py` `reset()` docstring; `.ci/media/bridge.sh` comment above the bridge renet build), so its licences verify under the bridge's production-key renet with no build change. Context 5's premise that only signer Workers hold the key is wrong for the dev gateway. `npm run vm:check` P4 already mints exactly this token (`rediacc_ci.drills.vm_check.DrillAccount.mint`: a TEST_MODE login, the subscription kept across runs while it has issuance headroom, a token scoped `license:read`, `license:activate`, `subscription:read`), and the e2e global setup does the same through `.account-state` (`packages/e2e-tests/src/utils/licence.ts` `ensureAccountToken`). The recorder reuses `DrillAccount.mint`; no new module.
- Bench (rejected). Needs the WAF allowlist, the operator's bench account, Bitwarden and an IP-bound token, none of which a local recording needs.
- FREE (rejected). The cast would show the FREE warning on every create and need `--yes`.

**Token handling.** `_tutorial_licence_env` in `.ci/media/tutorials.sh` runs `DrillAccount.mint` against this worktree's dev gateway, starting one (`lib.Drill.restart_gateway`, then `detach_gateway`, as vm:check's A0 does) when none answers, and writes `REDIACC_TOKEN`, `REDIACC_ACCOUNT_SERVER` and `TUTORIAL_LICENCE_REQUIRED=1` into a 0600 file. The server is named at the host's VM-network address (`wire.bridge_host`, 192.168.111.254), never localhost, because the bridge sends its licence requests there and each licence's renewalUrl is stamped from the request. The recorder copies the file to the bridge over stdin as `/tmp/rec/.licence.env` (0600), deletes the host copy at once, sources it in each record command (`set -a; . /tmp/rec/.licence.env; set +a`) and deletes the bridge copy after the loop or on a failed recording. The token never appears on an argv, in the log or in a cast. `tutorial-licence.sh` returns 1 when `TUTORIAL_LICENCE_REQUIRED=1` and the token or server is missing.

**IP binding.** The token is minted over loopback with no API call, so its first use, and with it its IP binding, is the bridge's `rdc`. No rebind branch is needed.

**No Ceph for recording.** `ops up` re-bootstraps Ceph on every run without unmapping the clients' RBD devices, so on a running fleet the recorder's `ops up` failed with "RBD client on rediacc11 is stuck: stale mapped device(s) /dev/rbd0" (2026-12-01). No tutorial uses Ceph, so the recorder provisions with `PROVISION_CEPH_CLUSTER=false`. The renet defect itself (CleanupState wipes the cluster without unmapping clients) is a separate finding for the renet owner.

**Bridge fixes found on the first live run (2026-12-01).** With licensing working, three more defects stopped the two recordings, each fixed in the recorder: the bridge lacked `keyctl`, so `rdc doctor` failed its Secret store check (keyutils joins the bridge install); two executor daemons left by one recording (about 150 MB each on the 1 GiB bridge) got the next recording's parallel `rdc machine setup` runs OOM-killed (the recorder stops them before each recording), and even without them the two setups beside one daemon still hit the OOM killer (the bridge gets a 2 GiB swap file once). The 13-column Repositories table of `rdc machine status` floored at 113 columns in the 107-column recording; the CLI table fitter now runs a second pass to 6 columns per cell before overflowing.

**Leak guard.** `validate-tutorial-cast-output.js` refuses a cast holding an API or root token shape (`rdt_`/`rdr_` plus hex) or a `REDIACC_TOKEN=` assignment, reporting only the prefix.

**Out of scope.** Publishing the re-rendered videos to R2 is an operator approval (media-pipeline rule).

## Boxes

- [ ] R1 [live] Reproduce today's failure on the fleet with one tutorial and no token. Accept: the run's exit status and the quoted failing line in the tick evidence. (Observed 2026-12-01: `./run.sh www tutorials record tutorial-monitoring --force --keep-vms` stopped at `rdc repo create my-app` with "Not logged in ... rdc auth login --token <token> or set REDIACC_TOKEN".)
- [ ] W1 [writer] `_tutorial_licence_env` in `.ci/media/tutorials.sh` reusing `vm_check.DrillAccount.mint`, the 0600 file, the bridge copy over stdin, its deletion on success and failure, and the hard failure in `tutorial-licence.sh` under `TUTORIAL_LICENCE_REQUIRED=1`. Accept: `npm run check:ci-shell-format` rc 0, `shellcheck -S warning .ci/media/tutorials.sh .ci/tutorials/lib/tutorial-licence.sh` rc 0, and `TUTORIAL_LICENCE_REQUIRED=1 bash -c '. .ci/tutorials/lib/tutorial-licence.sh'` exits 1 with no token set.
- [ ] W2 [writer] The recorder provisions without Ceph (`PROVISION_CEPH_CLUSTER=false`). Accept: a record run on the running six-VM fleet passes the provision step.
- [ ] W3 [writer] The leak guard in `validate-tutorial-cast-output.js`, with selftest controls for a token, a token split across two writes and the assignment form, all refused. Accept: `npm run check:ci-tutorial-casts` rc 0.
- [ ] W4 [writer] Rewrite the two stale lines that still instruct `REDIACC_SKIP_MACHINE_ACTIVATION=1` (Context 1). Accept: `git grep -n REDIACC_SKIP_MACHINE_ACTIVATION -- ':!agent' ':!.ci/config/env-manifest.json'` prints nothing.
- [ ] R3 [live] Record `tutorial-monitoring` and `tutorial-backup-restore` with W1-W3 in place, then `extract`, `generate` and `video` for those two. Accept: each record run rc 0, each cast passes W3's validator, and `npm run check:ci-tutorial-commands`, `check:ci-tutorial-parity`, `check:ci-tutorial-casts`, `check:ci-vocabulary-parity` rc 0.
- [ ] R4 [live] Re-record the remaining tutorials that create or fork a repository, then `extract` and `generate`. Accept: `npm run check:ci-tutorial-casts && npm run check:ci-tutorial-parity && npm run check:ci-tutorial-caption-sync` rc 0 and `npm run validate:content-media -w packages/www` rc 0.
- [ ] OP1 [operator] Approve publishing the re-rendered tutorial videos to R2 (media-pipeline rule: no publish without explicit approval). Accept: the operator's answer quoted in the tick, then the publish command's rc 0.

## Risks

- The recorder shares vm:check's dev login (`vm-check@rediacc.dev`) and resets its password on every mint. vm:check holds its own token after P4, so a recording does not break a running vm:check, but both draw on one subscription's monthly issuances; `subscription_reuse_refusal` recreates it when headroom runs out, which orphans earlier licences (a tutorial chain re-run then re-issues them).
- A worktree with no dev gateway starts one (about a minute and a few GB of memory) and leaves it running.
- Recording is restart-from-zero (`.claude/skills/tutorials/SKILL.md`), so a failed batch re-runs after a fresh token.
