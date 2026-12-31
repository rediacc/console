<!-- Split out of CLAUDE.md. CLAUDE.md carries the standing rules that must be
obeyed every turn; this file is lookup material, read when the thing it describes actually happens. Keep the pointer line in CLAUDE.md in sync. -->

# Suppression mechanisms and the BLOCKER convention

Every escape hatch in the repo (allowlists, blocklists, overrides, ignore lists) must carry a substantive `BLOCKER:` comment. CI enforces the presence and quality of each BLOCKER through a shared validator; this is the single escape mechanism — no lazy `# no fix` or `# tbd` suppressions.

### When a suppression is the wrong answer

**Suppressions are for when the alternative is worse. Reach for one only after establishing that.** The test is not "is this annoying to fix" — it is whether the BLOCKER reason you are about to write is *true*.

A suppression whose stated reason does not hold is worse than no suppression at all, because the next reader inherits a false justification and has no way to tell it apart from a real one. That reader will not re-derive it; the whole point of the convention is that they trust it.

Worked example (2026-08-05). A Go dependency bump deleted an API renet used, and blocklisting the module at its 0.x line looked reasonable: it would keep emitted telemetry byte-identical while the migration waited. Checking what actually flowed through the call site showed every attribute was already a string, so the "keeps behaviour identical" reason was vacuous — there was no
behaviour to preserve. The 3-line migration was strictly better, and the suppression would have parked an untrue reason in the tree indefinitely. **Verify the reason before you write it, the same way you would verify a gate's finding.**

### Inline markers are not a mechanism

An inline lint or type suppression (a Python `noqa`, `type: ignore` or `pylint: disable` comment, a TypeScript `@ts-` directive, an `eslint-disable` or `biome-ignore` comment, a Go `nolint`, a shellcheck or hadolint directive) is banned outright (operator ruling 2026-10-08), so none of them appears in the table below.
`check:ci-inline-suppressions` holds console, private/renet and private/account to zero markers and names each one it finds by file and line. Its shrink-only baseline drained to zero and was deleted (agent/plans/PLAN-inline-suppressions.md box F, 2026-10-14); a file at the old path, `.ci/config/inline-suppressions-baseline.json`, is itself a failure, and `--write-baseline` is refused.
The pre-edit and pre-bash guards (`block_suppressions.py`, `block_suppressions_shell_write.py`) refuse an edit that adds a marker, through the same scanner. A deliberate exception is a per-file entry in the linter's own config carrying a `BLOCKER:` reason, read by the rows below.

### Current sites

**WHICH mechanisms exist is derived, not listed.** The authority is the `suppressions` region of [`scripts/data/doc-registry.md`](../../scripts/data/doc-registry.md), rewritten from the tree by `npx tsx scripts/gen/gen-docs.ts --write`: every tracked non-source, non-prose file carrying a `BLOCKER:` line, with its comment form. A new allowlist appears there the moment it exists,
and `.ci/rediacc_ci/tests/gates/test_gate_docs_gen.py` (collected by `check:ci-pytest`) fails if the region has drifted from the tree.

The table below is the part that CANNOT be derived, and it is deliberately narrower: which script READS each mechanism, and the per-mechanism liveness arrangements. The generator refuses to compute the reader column, and the reason is measured rather than aesthetic -- a grep-for-the-basename version was built and observed flipping mid-run when an unrelated peer session staged a
file, so the cell churned on edits that touched no suppression at all. Read this table for the notes; read the derived region for the inventory. **It is not exhaustive, and must not be read as a census** -- a mechanism absent from these rows is not thereby unknown to the repository.

**Where they live.** Fifteen of these files sat at the repository root until W4 P2 moved them into `.ci/policy/` (2026-09-06). `scripts/lib/policy-paths.ts` is the single seam that answers where one is; `.ci/policy/README.md` carries the predicate for what belongs there and the recorded reason `.ci-trigger` stayed at the root. Readers still name them by BARE NAME through that seam,
so a grep for `.deps-upgrade-blocklist` will find the name in code that is correct.

| Mechanism | File | Reader |
|---|---|---|
| Prod npm audit allowlist | `.ci/policy/.audit-prod-allowlist` | `.ci/rediacc_ci/security/audit.py` |
| Dev npm audit allowlist | `.ci/policy/.audit-allowlist` | same |
| npm dep upgrade blocklist | `.ci/policy/.deps-upgrade-blocklist` | `scripts/gates/check-deps.ts` |
| Go dep upgrade blocklist | `.ci/policy/.go-deps-upgrade-blocklist` | `.ci/scripts/quality/check_go_deps.py` |
| Embed-asset upgrade blocklist | `.ci/policy/.embed-assets-upgrade-blocklist` | `scripts/gates/check-embed-asset-freshness.ts` |
| GitHub Actions upgrade blocklist | `.ci/policy/.actions-upgrade-blocklist` | `scripts/gates/check-actions.ts` |
| Toolchain and docker pin holds (`npm run pins -- hold`) | `.ci/policy/.pins-upgrade-blocklist` | `scripts/lib/pins/status.ts` `holdOf`; liveness in-gate in `scripts/gates/check-pin-freshness.ts` |
| Breakpoint drift acceptance | `.ci/breakpoint/.breakpoint-drift-accept` | `.ci/breakpoint/scripts/check-breakpoint-drift.sh` |
| Dead-bash discovery allowlist | `.ci/policy/.dead-bash-allowlist` | `scripts/gates/check-dead-bash.ts` |
| CI parity exemptions (direction-tagged) | `.ci/policy/.ci-parity-exempt` | `scripts/gates/check-ci-parity.ts` |
| `package.json` overrides | `package.json`: `overrides` + `_overridesReasons` | `scripts/gates/check-overrides-reasons.ts` |
| knip suppressions (`ignore*` arrays) | `knip.jsonc` (inline `// BLOCKER:` comments) | `scripts/gates/check-knip-blockers.ts` |
| Plan-file housekeeping exemptions | `.ci/policy/.plan-housekeeping-allowlist` | `.ci/rediacc_ci/quality/plan_housekeeping.py` |
| Runner sizing exemptions | `.ci/policy/.runner-advice-allowlist` | `.ci/scripts/quality/check_runner_advice.py`. Liveness is enforced **in-gate** rather than by a `check-suppression-liveness.ts` probe, because the oracle (does this entry still suppress a MOVE_TO_SLIM finding?) *is* the comparison the gate already performs; same arrangement as `.profiler-coverage-allowlist`. Note the gate's own bootstrap rule, which is a suppression of a different kind: while `runner-sizing-baseline.json` is **pristine** (`refreshed_at` null and zero jobs) the gate warns and exits 0, because nothing has been measured yet; every other below-floor shape is a hard refusal, and `--refresh` will not write a baseline below the 5-job floor. Seeded therefore always means enforced, which is the only reason the pristine pass is not a permanent hole. The baseline carries `"format": 1`; an unknown, missing or corrupt version and any malformed job record are refused by name (naming the job and the field), never as a traceback, and `--refresh` refuses to merge into a version it cannot read |
| syncpack source exclusions | `.ci/config/syncpack-source-exclusions.json` | `.ci/scripts/quality/check_syncpack_sources.py`. A manifest declaring dependencies must be matched by a `source` glob or excluded here with a `BLOCKER:` reason; eight are, deliberately (two tutorial sample apps whose versions are part of the lesson text, four independently deployed Workers, `private/account/e2e`, and `private/account/web`'s own React tree). Liveness is **in-gate** rather than a `check-suppression-liveness.ts` probe, on the `.runner-advice-allowlist` precedent: the oracle (is this path still a tracked manifest that declares dependencies?) *is* the comparison the gate already performs, and it refuses an entry that suppresses nothing. The gate also refuses outright — CANNOT VERIFY, not a pass — when a directory its config names is absent, because it is about a SUBMODULE and an unchecked-out submodule turns a correct exclusion into a "dead entry" finding |
| Language-policy exemptions | `.ci/policy/.language-policy-allowlist` | `.ci/scripts/quality/check_language_policy.py`. Ruling 7 (`docs/ci-overhaul/04-decisions.md`) makes `.ci` and `.claude` Python; this list is the bash that survives that ruling permanently. There is no backlog any more: the shrink-only baseline that froze the port's backlog was drained and deleted (PLAN-retire-bash-oracles section 12 G1), so the gate runs STRICT and every tracked bash file in the covered trees must be named here. Three entry kinds because the oracle differs: a `tree:<prefix>/` entry is live while the directory still holds bash, a `shim:<path>` entry is live while the file exists AND its effective body is still ONE line -- a shim that grew into a program is refused by name, because "one-line shim" was the whole of its justification -- and a `file:<path>` entry is live while the path is still tracked bash, and is refused for a one-line body, which must be a `shim:`. Liveness is enforced **in-gate** on the `.runner-advice-allowlist` precedent: the oracle (does this entry still cover a real bash file?) *is* the comparison the gate already performs, so a probe in `check-suppression-liveness.ts` would be a second implementation of one question. The BLOCKER QUALITY rule is not reimplemented either: the gate calls `rediacc_ci.core.blocker_validator` in process and prints what it says (the bash validator it once shelled out to was deleted in section 12 U1). The allowlist PARSE half no longer has a copy here: `parse_allowlist` calls `rediacc_ci.core.allowlist.parse_text` |
| Host-toolchain exceptions | `.ci/policy/.host-toolchain-exceptions` | `.claude/rediacc_hooks/guards/block_host_toolchain_run.py`, through `policy_path()`. The only entry in this table read by a HOOK GUARD rather than by a gate. The guard routes a command into the devbox when the host lacks the toolchain it needs, and an entry here says the host is the only place a particular command can run -- which is true of exactly one category, a host-only interactive auth ceremony a headless container cannot complete. It ships EMPTY, and the category it REFUSES is the interesting half: "the devbox does not carry it" is a bug report against `.devcontainer/Dockerfile`, not an exception, and `DEVBOX_GAP_PHRASES` in the guard rejects that reason family directly because the generic BLOCKER rules cannot see it -- "the devbox image has no aws" is specific, over the thirty-character floor, and passes every one of them |
| Commit epic attributions | `.ci/config/commit-attributions.json` | `scripts/gates/check-pr-task-trailers.ts`. Operator ruling 2026-09-30: a commit that reached a PR branch without a `PR-TASK:` trailer (pushed from a machine whose commit-msg hook was not installed) is attributed to its epic here, because rewriting published history costs more than a recorded exception. JSON with no comment support, so each entry carries its own `reason` (at least 40 characters) beside a FULL sha and an epic id that must be in `agent/worklist/epics.jsonl`; it deliberately carries no `BLOCKER:` line, since the entry is an attribution to a reviewing epic rather than a waiver of a check. Liveness is **in-gate** on the `.runner-advice-allowlist` precedent: an entry whose sha is not reachable from the tip being judged is refused as STALE (a rewrite killed it, re-checked after one unshallow so a shallow CI checkout cannot fake it), one whose commit carries a trailer is refused as REDUNDANT, and a duplicate, a short sha or an unknown epic is refused by name. An entry for an already-merged commit is inert rather than an error. The success line counts the attributed commits, so an attribution is never silent, and a missing file means no attributions |
| One-shot `gh` read exemptions | `ALLOWED` in `.ci/rediacc_ci/quality/gh_retry_reads.py` | The same module (`check:ci-gh-retry-reads`, PLAN-gh-retry G9). In code rather than in `.ci/policy/`, on the `cli_proxy_safe_output.py` precedent: each entry is a `<path>::<function>` key with a `BLOCKER:` reason validated by `rediacc_ci.core.allowlist.validate_reason`, and the function may be the caller or the wrapper that holds the spawn, so a wrapper with its own retry ladder is excused without excusing its caller's other reads. Liveness is **in-gate** on the `.runner-advice-allowlist` precedent: an entry that excuses no unretried read is refused as STALE, and every excused site is printed on every run. Beside it, and deliberately not policy, `.ci/config/gh-retry-reads-baseline.json` freezes the one-shot reads found outside the plan's modules as shrink-only DEBT: a new read reds, a fixed one reds until `--write-baseline` drains it, and the drain refuses any added row |
| Override-range edge exceptions | `.ci/config/override-range-exceptions.json` | `scripts/gates/check-override-ranges.ts` (`check:ci-override-ranges`). One entry excuses one lockfile edge (lockfile label, dependent key, dependency, declared range) whose dependent pins a version below an `overrides` floor, while the override stays in force for every other edge. JSON has no comment syntax, so the file's `$comment` array holds the prose and each entry carries a `reason` that must start with `BLOCKER:` and pass the shared quality rules, and is validated in the gate. Liveness is **in-gate**: an entry that excuses no out-of-range edge in the run is STALE and fails, every excused edge is printed on every run, a red one included, and the shape line counts them. Seeded 2026-12-03 (operator ruling ASKED:2026-12-03) for miniflare's exact `ws` 8.21.0 pin, which GHSA-37g9-w4hg-h9qr rejects; retired when a miniflare release accepts `ws >=8.23`. |
| Plan-dependency waivers | `DEPS-WAIVED: <reason, 12+ chars>` in a `--lease`, `--tick` or `--plan-tick` evidence string | `.claude/hooks/stop/worklist.py` through `wl_plandeps.waiver` (PLAN-plan-dependencies T7). It overrides the refusal for one item whose plan waits on an unfinished `Depends-On:` prerequisite, and the guide shows it as `(deps waived: ...)` on that item. It lives in the event log, not in a file, so its liveness is the item's own: a waiver dies with the tick it rode. |
| Pin registry ignores | `.ci/config/pins.json`: `ignores`, `literalExclude` and `submodules.unscanned` | `scripts/gates/check-pin-registry.ts`. An ignore excuses a scanner hit the registry should not claim (a release version injected at build time, a dated research record); each carries a `BLOCKER:` reason, and one that claims no line any more is red as a dead ignore. `literalExclude` and `submodules.unscanned` entries carry the same reason check and go dead too: an exclusion glob that covers no tracked file, or an unscanned path missing from `.gitmodules`, is red |
| Held-major exceptions | `.ci/policy/deps-major-exceptions.json` | `scripts/gates/check-deps.ts`. A blocklisted major whose first release on the next line is 90+ days old fails unless excused here; owner + reason + exactly one of a re-checked blocker (peer-range, engine-floor) or an expiry <=30 days out. Liveness in-gate (stale/dead/expired), because the oracle is the registry and check-suppression-liveness is offline by rule |
| ruff per-file ignores and allowed unused imports | `pyproject.toml`: `[tool.ruff.lint.per-file-ignores]` and `allowed-unused-imports` under `[tool.ruff.lint.pyflakes]` | `.ci/rediacc_ci/quality/lint_config_liveness.py`, chained after the lint by `.ci/scripts/quality/check_python_lint.py` (`check:ci-python-lint`). Inline suppression markers are banned (operator ruling 2026-10-08), so a deliberate pattern lives in these two tables, one `# BLOCKER:` line per (glob, code) pair or name; the group ends at the next BLOCKER line, a blank line or the end of the array, and the reason is one line. The tables are read line by line and again by `tomllib`, and a disagreement between the two (an inline table, `extend-per-file-ignores`) is refused. Liveness is **in-gate** on the `.runner-advice-allowlist` precedent, with ruff as the oracle: the tree is linted with both tables switched off and again as written, an entry that covers no finding of the first run is refused as dead with its line number, and the second run checks the gate's own glob matcher against ruff on every finding. An empty universe or a matcher that disagrees with ruff is CANNOT VERIFY, exit 1. A directory-wide glob such as `.claude/hooks/**/*.py` proves only that one site still exists and admits a new site with no marker; a per-entry count ratchet was rejected as a second baseline, so the BLOCKER names the contract, the gate prints every entry's site count on each run, and a site outside the contract is a review finding |
| golangci-lint exclusion rules | `private/renet/.golangci.yml`: `linters.exclusions.rules` | `.ci/rediacc_ci/private/run_renet.py` (`check:ci-renet`) reads the rules line by line before a linting stage (`all`, `quality`) and refuses one with no `# BLOCKER:` line in the comment block above it, a reason `rediacc_ci.core.allowlist.validate_reason` rejects, or a config in which no rule is read (CANNOT VERIFY). Liveness is **in-gate**: `private/renet/.ci/scripts/quality/lint.sh` intersects golangci's `warn-unused` lines across the linux, darwin and windows runs and fails on a rule that skipped nothing on all three, so a rule live on one GOOS stays in the file. |
| Biome cognitive-complexity exemptions | `biome.json`: the overrides that set `complexity/noExcessiveCognitiveComplexity` off | `biome lint`, which reads no reason, so it is recorded here. BLOCKER: each listed file still passes ESLint's `sonarjs/cognitive-complexity` of 10 (`eslint.config/typescript.js:292`), so the exemption lasts only until `agent/plans/PLAN-biome-only-lint.md` retires ESLint, and each file is then refactored under the limit or its exemption is argued. The `packages/www/public/scripts/*.js` entries are different: ESLint ignores `packages/www/public/**` (`eslint.config/ignores.js:48`), so no complexity check reached those files before either. |
| Biome autofix disabled for `useStringStartsEndsWith` | `biome.json`: `linter.rules.nursery.useStringStartsEndsWith` carries `"fix": "none"` | `biome check`, which reads no reason, so it is recorded here. BLOCKER: biome 2.6.9 rewrites `body[i] === '{'` inside a loop to `body.startsWith('{')`, dropping the index `i` and changing behaviour (seen in `packages/cli/src/services/guard/shell/dedicated.ts`), so the rule still reports at error level but `check --write --unsafe` no longer applies its fix. The reason holds until a biome release keeps the index, proven by planting `body[i] === '{'` in a loop and running `biome check --write --unsafe` on it.
| Biome exported-type-alias plugin exclusion | `biome.json`: the `biome-plugins/no-exported-type-alias.grit` override's `includes` entry `!packages/ai-knowledge/src/schema.ts` | `biome lint`, which reads no reason, so it is recorded here. BLOCKER: `Card` and `CardFile` are the `z.infer` of the file's own schemas, so there is no original type to name instead of an alias; the exclusion lasts while the file derives its types from the schemas. |
| Biome exhaustive-dependencies exemption | `biome.json`: the override that sets `correctness/useExhaustiveDependencies` off (`private/account/web/src/hooks/**/*.ts`) | `biome lint`, which reads no reason, so it is recorded here. BLOCKER: the hooks under that glob list dependencies on purpose that their bodies do not read. RunPanel's focus effect no longer needs an entry: it reads `prefill` in the body, so the rule is satisfied for that file and still reports a missing dependency anywhere else in it. |
| Biome document-cookie exemption | `biome.json`: the override that sets `suspicious/noDocumentCookie` off (`private/account/web/src/lib/signed-in-hint.ts`) | `biome lint`, which reads no reason, so it is recorded here. BLOCKER: the hint cookie must be cleared in browsers without the Cookie Store API; the file writes only that one non-secret `rdc_signed_in` hint cookie. |
| Biome noninteractive-tabindex exemption | `biome.json`: the override that sets `a11y/noNoninteractiveTabindex` off (`private/account/web/src/pages/join/SignStep.tsx`) | `biome lint`, which reads no reason, so it is recorded here. BLOCKER: the agreement text stands in a labeled scroll area, and Safari gives a scroll area no keyboard stop of its own, so without `tabIndex` a person without a mouse cannot read the contract before signing it. The exemption ends when Safari makes scroll areas focusable by itself. |
| Biome raw-element and inline-style plugin exclusions | `biome.json`: the `!private/account/web/src/<file>` entries in the overrides of `biome-plugins/no-raw-table.grit`, `no-raw-select.grit`, `no-raw-checkbox.grit`, `no-raw-button.grit` and `no-inline-style-prop.grit` (the globbed `!` entries for `components/ui/**` and the tests are scope, not exclusions), each with its own `BLOCKER:` reason in `.ci/config/settings-ui-lint-exclusions.json`, one entry per (plugin, file), since biome.json takes no comments | `scripts/gates/check-settings-ui-lint-exclusions.ts` (`check:ci-settings-ui-lint-exclusions`): the list and biome.json must name the same pairs, every reason starts with `BLOCKER:` and names the plan batch that removes it, the list only shrinks against its committed state, and liveness is in-gate: each excluded file is linted with its exclusion removed (in a temp mirror, never by editing biome.json), and an entry whose file no longer trips its plugin is refused until the entry and the exclusion are deleted together. |
| Reggate legacy debt baseline and stamped retire | `.ci/policy/reggate-debt-legacy.json` (`reason` starting `BLOCKER:`, `sigs`), and `retire` records in `agent/reggate/<branch>.jsonl` written by `worklist.py --reggate-retire <me> <sig8> ASKED:<YYYY-MM-DDTHH:MM>Z <reason>` | `.ci/rediacc_ci/quality/reggate_debt.py` (`check:ci-reggate-debt`), folding the ledgers through `.claude/hooks/stop/wl_reggate.py`. Liveness is in-gate through RD6: a baseline sig that is paid or names no debt fails, and so does one added since the merge-base, so the file only shrinks until `agent/plans/PLAN-reggate-debt-collection.md` R10 deletes it. A `retire` pays a debt only with the `ASKED:` minute the verb checked against an operator answer; one without the stamp pays nothing. |
| Backup-scan synthetic fixtures | `BACKUP_SECRET_FIXTURES` in `.claude/rediacc_hooks/git/githooks.py` | The same module's backup secret scan (`outgoing_secret_shapes`, run by the pre-push hook on a `refs/backup/**` push). In code on the `gh_retry_reads.py` precedent, because a literal in a tracked policy file would itself trip the scan: each entry names one exact literal by its sha256 and the exact paths it is admitted in, with a `BLOCKER:` reason `rediacc_ci.core.allowlist.validate_reason` accepts (`.claude/rediacc_hooks/tests/test_githook_backup_ref.py`). Any other value of the same shape, the same literal in another path, and a real shape beside it on one line stay refused, and every admitted hit is printed on each scan. The fixture files at HEAD carry a value off the key shape (held by the same test file), so an entry covers only history that cannot be rewritten and is retired once that history is on a remote. Seeded 2026-12-05 for the boot-matrix SES fixture of `73a2b777b5` and `93a6433f23`, which refused every backup sync of 1121-1 from 2026-12-02. |

### Format

**Comment-friendly files** (shell / conf / txt):
```
# BLOCKER: <reason explaining who pins what / why fix cannot be taken / when to revisit>
<entry>
```
A blank line resets the tracked BLOCKER, so a single BLOCKER covers a grouped list until the next blank line.

**Inline** (`.deps-upgrade-blocklist` / `.go-deps-upgrade-blocklist`):
```
package-name  # BLOCKER: <reason>
```

**Direction-tagged** (`.ci-parity-exempt`), because parity is a two-way relation and the two directions need different justifications:
```
# BLOCKER: <reason>
ci-only  .ci/scripts/quality/check_branch.py
```
`ci-only` means CI runs it and the local gate set deliberately does not; `local-only` is the reverse. The liveness oracle differs per direction, so the tag is load-bearing rather than documentation: a `ci-only` entry is live while some workflow still invokes it, and a `local-only` entry is live while the local gate set still runs it. The shared parser takes the first
whitespace-separated token, so `scripts/gates/check-ci-parity.ts` and the liveness probe both split the second column off explicitly.

**PR conditions.** A hold that waits on a PR says so in one machine-read spelling, anywhere in the entry's comment block or on the entry line:
```
# BLOCKER: <reason the hold exists>
# REVISIT WHEN PR #589 MERGES
k3s
```
A bare `#N` means this repository (`WK_GH_REPO`), and `owner/repo#N` names any other. The clause binds to every entry of its block, a blank line ends the block, and so does a `# BLOCKER:` line that follows an entry. `python3 -m rediacc_ci.core.allowlist conditions <file>` is the parser (`parseConditions()` in `scripts/lib/blocker-validator.ts` is its client).
Any other phrasing that pairs `revisit`, `lift`, `remove` or `drop` with `when`, `once`, `after` or `until` and a `#N` is refused as loose wording, because a human reads it as a condition and no gate can; write an issue number as `issue 87`, without the `#`. The k3s hold above outlived PR #589 by sixteen days because its clause was free text.

**JSONC files** (knip.jsonc) use real `// BLOCKER: <reason>` comments with the same group semantics as shell files: one BLOCKER covers the entries after it until a blank line or the end of the array. Staleness of knip ignore entries is enforced by knip itself (`--treat-config-hints-as-errors`), not by the BLOCKER validator.

**JSON files** (no comment support) use a parallel `_reasons` object with identical keys:
```jsonc
"overrides":         { "follow-redirects": "^1.16.0" },
"_overridesReasons": { "follow-redirects": "BLOCKER: axios pins <1.16.0; 1.16.0 fixes GHSA-r4q5-vmmm-2653" }
```

### Quality rules

A BLOCKER reason must be at least 30 characters (after normalization) and must not match any phrase in the banned-phrase list (`no fix`, `tbd`, `todo`, `ok`, `ack`, `later`, `will fix`, `dev only`, etc.).

Full banned list + implementation: **`.ci/rediacc_ci/core/allowlist.py`, and nowhere else**. `scripts/lib/blocker-validator.ts` (TypeScript) is its one remaining client, as of section 12 U1 (1a9adf506), which deleted the bash validator; adding a phrase there changes no verdict.
`test_gate_breakpoint_portability.py` reads `LOW_EFFORT_PHRASES` from this module to prove the vendored breakpoint copy is a subset, and `.ci/rediacc_ci/tests/test_blocker_implementations.py` asserts that no other file in the tree carries a table.

### Liveness: is the entry still needed?

The BLOCKER convention proves a reason **exists**. It cannot prove the reason is still **true**. Those are different failures, and the second one is invisible: Electron was removed from the product and **101 suppression entries justified by electron dependency chains stayed behind** — the entire `.audit-allowlist` (18) plus 83 in `.audit-prod-allowlist` — because nothing checked
whether the suppressed thing still existed.

`npm run check:ci-suppression-liveness` (`scripts/gates/check-suppression-liveness.ts`) closes that half. One **probe** per mechanism, each pairing the suppression file with the *oracle* that decides whether an entry is load-bearing:

| Mechanism | Oracle | Tier |
|---|---|---|
| `.ci/policy/.deps-upgrade-blocklist` | name declared in some `package.json` | fail |
| `.ci/policy/.go-deps-upgrade-blocklist` | module in a `go.mod` `require` | fail |
| `.ci/policy/.embed-assets-upgrade-blocklist` | base is a renet Dockerfile `ARG` **and** a known source | fail |
| `.ci/policy/.actions-upgrade-blocklist` | action has a `uses:` under `.github` | fail |
| `.ci/config/pins.json` ignores, exclusions and unscanned submodules | not probed by this gate: `check:ci-pin-registry` reds an ignore that claims no hit in a present repo, an exclusion glob that covers no tracked file, an unscanned path missing from `.gitmodules`, and any reason that fails the BLOCKER quality check | fail, in `check:ci-pin-registry` |
| `package.json` `overrides` | key resolves to a `package-lock.json` node | **warn only** |
| `.ci/policy/.dead-bash-allowlist` | glob root exists / dispatch prefix matches a function / manual file exists | fail |
| `.ci/policy/.ci-parity-exempt` | a `ci-only` entry is still invoked by some workflow | fail |
| every BLOCKER file (`BLOCKER_FILES` in `scripts/lib/suppression-liveness.ts`) | `pr-conditions`: a `REVISIT WHEN PR #<N> MERGES` clause whose PR `.ci/config/merged-prs.json` records as merged fails, and so does loose wording of such a condition. A `.ci/policy/` dotfile missing from `BLOCKER_FILES` fails too | fail |
| `.audit-*` | advisory present in `npm audit` of at least one tracked lockfile, submodules included | fail — owned by `audit.py` |
| `knip.jsonc` | — | knip self-detects via `--treat-config-hints-as-errors` |

Three rules this gate is built on, all learned the hard way:

- **No oracle, no verdict.** Each probe declares a `minUniverse` floor and skips
loudly when its oracle returns less than that. `audit.py` holds the same rule by refusing a report that is no answer, and by condemning no entry while a lockfile could not be asked. It is deliberately NOT a ratio ("all entries condemned ⇒ suspicious"): that would have silenced the electron cleanup, which was right about 101 of 101 entries.
- **Overrides warn, never fail, and are never auto-removed.** An npm override is
prophylactic as much as reactive — it constrains what npm may resolve *tomorrow*. "Absent from the lockfile today" is not proof it is dead. Start its reason with `BLOCKER: preventive —` to opt out of the warning permanently.
- **Offline by construction.** Every oracle is a fact about the current
checkout, so a verdict can only change in the same commit that changes the repo. No probe may consult a registry, publish date, or version comparison — that is what the `.ci/config/release-age.json` deferral exists to prevent elsewhere.

**The merged-PR ledger.** `pr-conditions` stays offline by reading `.ci/config/merged-prs.json`, a committed record (`{"format": 1, "refreshed_at", "prs": {"owner/repo#N": {"mergedAt"}}}`), so its verdict moves only with a commit. `npm run check:ci-pr-condition-ledger` (`scripts/gates/check-pr-condition-ledger.ts`) is the online half and asks GitHub about every PR a clause names plus every PR the ledger records.
It fails when a clause-named PR merged and the ledger does not say so, and when a recorded row disagrees with GitHub. `--refresh` writes the merged PRs and stamps `refreshed_at`, refusing to write anything when a query went unanswered; `/r-land` runs it when it cuts the next branch, which turns `pr-conditions` red on every hold that just became liftable.
With no token the online gate skips loudly on a workstation and fails in CI; a 401, 403 or 429 is the same; a network error or a 5xx is a `::warning`, exit 0, and every PR it could not ask is printed as UNCHECKED.

### Adding / extending

- **New entry to an existing list**: prepend a `# BLOCKER: <reason>` line. The validator tells you exactly what to add when the gate fails.
- **New suppression mechanism**: (a) parse the list via the shared library's `parse_blockered_list` / `parseBlockeredList`; (b) validate via `verify_all_blockers` / `verifyAllBlockers`; (c) add a gate test under `.ci/scripts/test/gates/test-<mechanism>.sh` modelled on `test-overrides-reasons.sh`; (d) register a liveness probe in `scripts/gates/check-suppression-liveness.ts`, or state explicitly why the mechanism cannot have one (some genuinely cannot — `.cli-i18n-orphan-allowlist` holds runtime-assembled key *prefixes*, so proving one dead needs exactly the static analysis the allowlist exists to escape).

### Age policy

**npm majors: enforced.** Since 2026-10-01 (operator ruling) `scripts/gates/check-deps.ts` ages every blocklisted breaking bump from the first stable, non-deprecated release of the first line past its current version, not from `latest`, whose line restarts at every new major. It warns at 60 days and fails at 90 unless `.ci/policy/deps-major-exceptions.json` excuses the hold; an expired, stale or dead exception fails too, and a hold the registry cannot date is refused rather than read as young. Minor holds (playwright) are outside the clock.

**Everything else: entry age by blame.** `rediacc_ci.core.age` (formerly the shared bash library `.ci/scripts/lib/age-check.sh`, deleted once its last caller ported away) provides `entry_age_days` / `verdict`, which warn at 180 days and fail at 365; the Go dep blocklist reader composes them through `check_entry_age` in `.ci/rediacc_ci/quality/go_deps.py`. The other readers do not use it yet.

### Running the gate tests locally

```bash
npm run check:ci-pytest      # the gate tests, ported to pytest under .ci/rediacc_ci/tests/gates
npm run check:ci-security-audit       # the BLOCKER-gated npm audit
npm run check:ci-overrides-reasons    # the BLOCKER-gated package.json overrides
```
