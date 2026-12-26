"""META-GATE: a validator that PASSES when given nothing is broken by definition.

PORTED FROM `.ci/scripts/test/gates/test-gate-anti-vacuity.sh`, WHICH IS NOW RETIRED. The twin and this port agreed on every case over ten recorded runs in the ledger (deleted in commit:936280cd35) before the bash file was deleted, and nothing here reads or executes it any more.

WHY THIS EXISTS. This repo accumulated about twelve quality gates that were green because they could not fail. Two root patterns, both reproducible by simply removing the input:

  1. Dead path constant. The tree a gate walked was deleted (PR #513 removed
     packages/web, packages/desktop, packages/e2e). The glob returned zero files,
     the gate iterated zero times, and printed a checkmark.
     `check-www-only-translations.ts` compared two empty sets for months.
  2. Assertion disabled when its input is absent. Guarding the real assertion
     behind `if (existsSync(DIR))` means the assertion never runs in an
     environment where DIR is gitignored -- e.g. the R2-hosted tutorial audio
     tree, whose per-file check has never once executed in CI.

Both collapse to one testable property: point the validator at an EMPTY tree and it must exit NON-ZERO, complaining that its input is missing. If it exits 0, it is asserting nothing and its green run in CI means nothing.

REGISTRY POLICY. The registry below is explicit and hand-verified, NOT auto-discovered. Auto-discovery would sweep in generators, one-shot scripts and validators whose input genuinely is optional, producing exactly the kind of noise that gets a gate suppressed. Add a validator here only after confirming by hand that "no input" is a real failure for it rather than a legitimate
no-op.

TWO REGISTRIES WERE TWO ANSWERS TO ONE QUESTION while both files existed, and `test_the_registry_agrees_with_the_twins` held them equal by parsing the twin's array. The retirement resolves the hazard by removing one of the two answers rather than by dropping a control: there is now a single REGISTRY, this one, and no second list for it to drift against.

NONE OF THE FOUR CASES THAT PLANT A PROBE WRITES THE REAL TREE ANY MORE. Each builds its own COPY of `scripts/` and `.ci/scripts/` (`empty_tree_fixture`, the tree-building half of `run_against_empty_tree` split out so it can be reused before anything runs), writes the probe into THAT copy, and runs against it -- the real, tracked `scripts/` and `.ci/scripts/` are opened only for
reading, by `shutil.copytree`. This also retires the PID-keying the fixtures used to need: a name collision between two concurrent sessions was a real, measured failure (the `.gate-paths-exist` pair's "each cleanup deleting the other's file"), and a plant that lives in its OWN temp directory cannot collide with anything, in this battery or another session's.

NO XDIST GROUP SINCE 2026-10-05 (agent/plans/PLAN-prepush-full-cpu.md PF15). This module stayed in the real-tree group as a READER after its own plants moved into copies: every case reads the real `scripts/` and `.ci/scripts/` wholesale through `shutil.copytree`, and a real-tree WRITER elsewhere in the battery (`test_gate_docs_gen.py`'s `--write` case, `test_gate_paths_exist.py`'s and `test_gate_shrink_only_composition.py`'s plants) could land mid-copy and hand it a half-written file. Those writers now plant into copies too, so there is no writer left for a reader to be serialised against, and the session tripwire (`test_tree_tripwire.py`) fails any run in which a test changes a tracked path.
"""

import contextlib
import pathlib
import shutil

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

ROOT = paths.repo_root()

# REGISTRY -- one entry per line: `(<script>, <expected substring>)`. The substring pins the DIAGNOSTIC, not just the exit code: a validator that fails for an unrelated reason (a crashed import, a missing dependency) is not evidence that it detects a missing input.
#
# `.sh` and `.py` entries are repo-root-relative; `.ts` entries are relative to `scripts/`. TRANSCRIBED FROM THE TWIN, and kept equal to it by `test_the_registry_agrees_with_the_twins`.
REGISTRY: tuple[tuple[str, str], ...] = (
    ("check-translation-hashes.ts", "locale"),
    # Since 2bc9b47a3 the gate loads submodule-presence.ts, which anchors through repo-root.ts at import. Against an empty tree that anchor refuses first ("VACUOUS anchor": no directory holds package.json and .ci), before any locale directory is read; the refusal is the vacuity diagnostic, so it is what this row pins.
    ("check-translation-completeness.ts", "VACUOUS anchor"),
    # NOT registered: .ci/scripts/quality/check_account_probes.py. Its subject is .ci/rediacc_ci/core/account.py (the Python port of the retired account.sh), and this fixture DOES copy .ci/rediacc_ci, so on the "empty" tree the subject is present, all three probe assertions run for real, and the gate correctly exits 0. Registering it asserted that a gate must fail when its input exists. Its missing-subject branch ("nothing to check") is proven by its own selftest, which plants a tree without the module and requires a red.
    # NOT registered: .ci/scripts/quality/check-drill-verdicts.sh. Its sibling above is not registered either, for a different reason. The drill-verdict gate's subject is scripts/drills/lib.sh, and the fixture DOES copy scripts/ -- so on the
    # "empty" tree its subject is present, all four verdict assertions run for real, and it correctly exits 0. Registering it asserted that a gate must fail when its input exists, which is backwards; the meta-gate caught exactly that on the first run. Its own missing-subject branch is real but unreachable from here. Against an empty tree every oracle is unavailable, so the run is
    # vacuous and must FAIL rather than report "every entry is still load-bearing".
    ("check-suppression-liveness.ts", "vacuous"),
    # A mutation gate: it copies packages/cli into a sandbox, breaks the source, and requires the tests to fail. On an empty tree there is nothing to mutate, and "no source to mutate" must be a hard error - a mutation gate that reports success having mutated nothing is the purest form of the
    # class this meta-gate exists to catch.
    ("check-guard-mutations.ts", "required subject missing"),
    # It used to `exit 0` when private/renet was absent, silently taking govulncheck, deadcode and golangci-lint with it. Registered as the bash twin until W7P5 batch M5 retired that file; the port keeps the same three-armed guard and the same refusal, which is what this row pins.
    (".ci/rediacc_ci/private/run_renet.py", "required"),
    # Same submodule, same failure mode: with private/renet absent it would run `go test` over nothing and report that the licence tier map covers the
    # function registry. The CLI now derives its licence-issuance class from
    # that map, so a vacuous green here would launder a console defect too.
    (".ci/scripts/quality/check_renet_tier_map.py", "required"),
    # REPOINTED 2026-09-08 BY THE W7 P4 CUTOVER, both entries above and below. These pins name a gate BY PATH, and after a cutover the path names the twin rather than the registered gate. Nothing goes red when that happens: the harness keeps exercising the .sh, keeps passing, and silently stops covering the thing CI actually runs. Found by the batch-4 writer for tier-map; the types
    # entry is the same defect left behind by batch 3 and was swept here. Same shape again: `require_submodule ... || exit 0` becomes a hard fail
    # under CI=true (which this harness sets), so an empty tree is a loud
    # "required in CI but missing" rather than a green diff of nothing.
    (".ci/scripts/quality/check_renet_types.py", "required"),
    # Python lint. Against an empty tree `git ls-files` enumerates nothing and `ruff check` with no paths exits 0 -- indistinguishable from a clean repo, which is the exact shape this harness exists to catch. The input floor is therefore checked BEFORE the linter is even resolved, so the empty-tree failure is about VACUITY and not about a missing binary: an absent ruff would be an
    # ENVIRONMENT failure wearing a vacuity failure's exit code, and pinning that would assert nothing about the gate.
    (".ci/scripts/quality/check_python_lint.py", "VACUOUS INPUT"),
    # The type-check half of the same subject, and the same shape one layer up: against an empty tree `git ls-files` enumerates nothing, mypy handed an empty @file list exits 0 saying nothing, and the gate would then compare an EMPTY finding set against a 581-row baseline. That does not read as "no input"; it reads as "581 findings were fixed", which is a drain instruction rather
    # than a refusal. The MIN_PY_FILES floor is answered BEFORE the pin is read and before mypy is resolved, so the empty-tree failure is about VACUITY and not about a missing binary -- an absent mypy is an ENVIRONMENT failure wearing exit 77, and pinning that would assert nothing about the gate.
    (".ci/scripts/quality/check_python_types.py", "VACUOUS INPUT"),
    # Same shape, different subject: against an empty tree `git ls-files` returns no JS/TS at all and the detector would report "no inline Python" over zero files -- indistinguishable from a clean repo. The MIN_FILES floor turns that into a loud refusal. Its own detector controls run first and abort separately, so a control failure cannot masquerade as this one.
    (".ci/scripts/quality/check_inline_python.py", "VACUOUS INPUT"),
    # Against an empty tree there are no locale files at all, so every comparison is over an empty set and the gate would exit 0 reporting that every value matches. The MIN_PAIRS floor turns that into a loud refusal.
    (".ci/scripts/quality/check_i18n_value_types.py", "VACUOUS INPUT"),
    # Against an empty tree there is no baseline file and no workflow, so every headroom comparison is over an empty set and the gate would exit 0 while having compared nothing -- indistinguishable from full coverage. Both the missing-file path and the too-few-jobs floor say VACUOUS INPUT.
    (".ci/scripts/quality/check_job_timeout_headroom.py", "VACUOUS INPUT"),
    # Against an empty tree there is no .gitmodules, so nothing is declared and every completeness comparison is over an empty set -- which would read exactly like "all submodules present". The MIN_SUBMODULES floor refuses.
    (".ci/scripts/quality/check_scope_completeness.py", "VACUOUS INPUT"),
    # Against an empty tree there is no .claude/settings.json, so no hook command is parsed and every reference check is over an empty set -- which reads exactly like "every hook resolves". The MIN_COMMANDS floor refuses.
    (".ci/scripts/quality/check_hooks_resolvable.py", "VACUOUS INPUT"),
    # Against an empty tree there are no workflows, so no secret is referenced and the gate would report that every reference is reachable. The MIN_REFERENCES floor turns that into a loud refusal.
    (".ci/scripts/quality/check_actions_allowlist.py", "VACUOUS INPUT"),
    (".ci/scripts/quality/check_plan_housekeeping.py", "VACUOUS INPUT"),
    (".ci/scripts/quality/check_plan_boxes.py", "VACUOUS INPUT"),
    (".ci/scripts/quality/check_syncpack_sources.py", "VACUOUS INPUT"),
    (".ci/scripts/quality/check_secret_reachability.py", "VACUOUS INPUT"),
    (".ci/scripts/quality/check_bws_map.py", "refusing to pass vacuously"),
    # Against an empty tree the probe locale file is absent, so no rule set can be resolved at all and the gate would otherwise report that zero enabled rules are healthy -- which is what a healthy repo looks like too.
    (".ci/scripts/quality/check_lint_rule_liveness.py", "VACUOUS INPUT"),
    # Against an empty tree there is no .claude/agents at all, so every reachability assertion is over an empty corpus and the gate would exit 0 reporting that every agent is reachable -- which is what a healthy corpus looks like too. The missing-directory path and the MIN_AGENTS floor both say VACUOUS INPUT, and both are answered BEFORE wl_agents is imported: the fixture has no
    # .claude/hooks either, so an unguarded import would exit non-zero for an environment reason wearing a vacuity failure's exit code.
    (".ci/scripts/quality/check_agent_hint_liveness.py", "VACUOUS INPUT"),
    # An empty tree tracks no js/ts at all, so "every file reaches a linter" is trivially true over zero files -- indistinguishable from full coverage.
    (".ci/scripts/quality/check_lint_scope_coverage.py", "VACUOUS INPUT"),
    # Against an empty tree there is no gates.lock.json, no package.json and no mutator table, so no gate can be scheduled and every write verdict would be over an empty set -- which reads exactly like "no gate writes the tree". The input check runs BEFORE the controls, which need the mutator table themselves.
    (".ci/scripts/quality/check_gate_tree_writes.py", "VACUOUS INPUT"),
    # NOT registered here: .ci/breakpoint/scripts/check-breakpoint-drift.sh. This harness's fixture copies scripts/ and .ci/scripts/ but not .ci/breakpoint/, so the drift gate would fail with "No such file or directory" -- non-zero for a reason that has nothing to do with vacuity, which is precisely the false signal the REGISTRY POLICY above warns about. Its missing-manifest
    # behaviour is proven in test_gate_breakpoint_portability.py instead, where an isolated copy of the folder genuinely exists. The former autopilot-no-bypass / autopilot-workflow-invariants pair that used to be discussed here is gone along with the whole Autopilot subsystem (agent/plans/PLAN-remove-autopilot.md).
    # NOT registered here either: check-dead-bash.ts. Its "no input" is ZERO shell files, and this fixture is not empty of shell: it copies .ci/scripts/ (144 .sh files and 609 functions, measured 2026-10-01). The entry used to pass only because that partial corpus happened to hold dead symbols; with the fixture's copy of .ci/rediacc_ci removed the gate still reports 4 (three phase_* functions of linode-cluster-validation.sh and a mutate-check fixture), and with it the ports name all four, so the gate scans all 144 files, finds nothing dead and exits 0, which is a true
    # verdict over a real corpus rather than a vacuous one. Its genuine empty-tree refusal ("ZERO shell files") is proven in test_gate_dead_bash.py::test_empty_tree_is_vacuous, against a root that really holds no shell.
    # Both of its checks walk .github/workflows. The empty tree has no workflow YAML, so every invariant it asserts is over an empty set. It used to `exit 0` on a missing directory, which meant renaming the workflow tree would silently retire the gate.
    (".ci/scripts/security/check_workflow_gates.py", "blind"),
    # The empty tree has no package.json and no .github/workflows, so there is no gate census on either side and every one of its seven assertions would be over an empty set. It replaced check-ci-chain-parity.ts and check-gate-reachability.ts, which were registered here separately for the same property; both are gone.
    ("check-ci-parity.ts", "Refusing to run"),
    # The scope engine's workflow closure is computed by ITERATING `uses: ./.github/workflows/*` at runtime, never by matching names, so the test asserts a real closure over the real tree. On the empty fixture that
    # closure is {} and the assertion must fail: registering it pins the fact
    # that moving or renaming the workflow tree cannot silently turn the closure test into a tautology over an empty set.
    # A DIFF gate with no baseline and no ledger measures nothing, and "measured nothing" must never read as "found nothing". Against the empty fixture both its inputs are gone, so it must refuse to run. Its first draft did the opposite: a wrong ledger path made the protected set empty, so it reported OK on a planted fabrication. Only a control caught that.
    ("check-locale-only-edits.ts", "Refusing to run"),
    # repo-root.ts refuses at import, before the gate can say its own words, as for check-translation-completeness.ts above.
    ("check-english-only-edits.ts", "VACUOUS anchor"),
    ("check-jq-boolean-default.ts", "Refusing to run"),
    # Its DOCS_DIR is a hardcoded path constant, so this is root pattern 1 verbatim: point it at a tree without packages/www/src/content/docs and the glob returns zero files, every loop iterates zero times, and it printed "All external links are valid". Measured on the empty fixture before the guard was added, not inferred from reading it.
    ("check-external-links.ts", "Refusing to run"),
    # Root pattern 1 with a baseline bolted on, which makes it worse: with the locale trees absent it finds zero contamination AND every one of its 379 baselined findings looks fixed, so an unguarded version would either print a checkmark or fail for the wrong reason. It must refuse instead.
    ("check-locale-de-contamination.ts", "Refusing to run"),
    # Its sibling, and root pattern 1 again: three hardcoded locale-root constants, so a tree without any of them made it walk zero locales and print a checkmark. It was NOT registered here while it carried a second, subtler vacuity inside itself -- `if (!STOPWORDS[locale]) continue` silently skipped ar/ja/ko/ru/zh/et, which is how 379 German values lived in account-web's
    # ar/ja/ru/zh under a green gate. That skip is now a hard error naming the locale, so the only way left to make this gate assert nothing is to take its input away -- which is exactly what this entry pins.
    ("check-i18n-cross-locale.ts", "Refusing to run"),
    # The eight www-simplification gates, plus the untranslated-text gate whose skip this replaced. EVERY ONE of them is root pattern 1 or 2 by construction -- each walks a hardcoded packages/www path -- so an empty tree is the exact shape that would make them print a checkmark over nothing. check-docs-untranslated-text.ts is the reason this block exists: it used to `exit 0` with
    # "Docs directory not found, skipping", which is pattern 2 verbatim, and it was ALSO proven dead in the other direction (a wholly English paragraph in a German doc exited 0). A gate can be vacuous by having no input and vacuous by having no detector, and this repo has now paid for both.
    ("check-docs-untranslated-text.ts", "Refusing to run"),
    ("check-em-dash-surfaces.ts", "Refusing to run"),
    ("check-locale-config-divergence.ts", "Refusing to run"),
    ("check-dead-translation-keys.ts", "Refusing to run"),
    ("check-layout-overflow.ts", "Refusing to run"),
    ("check-hydration-clean.ts", "Refusing to run"),
    ("check-form-validation.ts", "Refusing to run"),
    # These two read packages/www/dist rather than the source tree. Their refusal is the difference between them and check:ci-seo's built-HTML scan, which SELF-SKIPS without a dist and has therefore been vacuous on every developer machine for its whole life.
    ("check-anchor-integrity.ts", "Refusing to run"),
    ("check-client-bundle-budget.ts", "Refusing to run"),
    # NOT registered here: .ci/rediacc_ci/tests/gates/test_gate_skip_plan_reconcile.py. Measured, not assumed: it passes all 55 assertions against the empty tree, because it is a pure unit test that builds every fixture it needs (its plans and job lists are constructed in-test, and it reads scope-map only
    # for the job-key list, which .ci/scripts carries into the fixture). Passing
    # with the repo absent is CORRECT for it rather than vacuous, so an entry
    # here could never fail and would be exactly the dead assertion this harness exists to catch. Its anti-vacuity controls are inline instead.
    #
    # NOT registered here either: .ci/rediacc_ci/tests/gates/test_gate_scope_baseline_attest.py,
    # for the same reason and measured the same way: all 75 assertions pass
    # against the empty tree (exit 0), because it too builds every fixture it needs. It drives the real createRepoIo with an INJECTED `run`, so it makes no git call, no gh call and no network call; the only repo files it reads are the three .ci/scripts/ci/*.cjs modules this harness copies in anyway. Passing with the source tree absent is CORRECT for it, so an entry here would
    # assert nothing. Its controls are inline instead, one per planted defect, plus three engine mutants run by hand during authoring (drop the `delete plan.reconciled`, drop the cheap-first mode gate, restore the one-green-run-per-sha pick) each of which flips a different case red.
    #
    # NOT registered here either: .ci/scripts/test/gates/test-scope-gate-outputs.sh, retired in W7 P5 with its cases carried by
    # .ci/rediacc_ci/tests/gates/test_gate_scope_gate_outputs.py, which this harness does not register because it registers bash gate tests only.
    # It was measured the same way and with the same result: all 6 cases pass against the empty tree (exit 0). It BUILDS the tree it needs -- it copies .ci/scripts/ci into a temp dir, `git init`s a repository there with the branch shape a baseline walk requires, and shims `gh` on PATH -- so the only repo input
    # it has is the .ci/scripts/ tree this harness copies in anyway. It reads no packages/, no private/, no .github/. Passing with the source tree absent is CORRECT for it, so an entry here could never fail. Its controls are inline, one per case, and the emitter control was proven
    # by a planted defect during authoring (suppress the run_*=false push in
    # scope-shadow.sh's emitter and case (a) goes red naming the dead emitter;
    # restore and it goes green). That same planted defect also caught a defect in the TEST: collecting the lines before the control check made the failing run exit silently with an empty log, which is a right exit code and a dead diagnostic. The control now runs first.
    #
    # NOT registered here either: .ci/scripts/test/gates/test-watchdog-supersession.sh, retired in W7 P5 with its cases carried by .ci/rediacc_ci/tests/gates/test_gate_watchdog_supersession.py, which this harness does not register because it registers bash gate tests only.
    # The same measurement was taken rather than reasoned: all 9 assertions pass against the empty tree (exit 0). Its only repo dependency is .ci/scripts/ci/watchdog-monitor.cjs, which this harness copies in, and every input to the decision under test is a literal in the test itself. Passing with
    # the source tree absent is CORRECT for it, so an entry here could never fail. Its controls are inline and were proven by hand during authoring: relaxing the predicate to drop `noFailures` flips "a real failure is never laundered as supersession" red, and relaxing
    # `newerRunExists === true` to `Boolean(newerRunExists)` flips
    # "newerRunExists is compared strictly" red. Both directions were run, not assumed. Its sibling test-watchdog-schedule-exemption.sh was unregistered on the same grounds and retired in the same batch.
)


@contextlib.contextmanager
def empty_tree_fixture():
    """Build the copied tree `run_against_empty_tree` runs a validator against, without running anything.

    Split out from `run_against_empty_tree` so a case that must PLANT a probe (four below) can write it into THIS COPY before anything runs, instead of into the real, tracked `scripts/` or `.ci/scripts/` -- the same directories other gates, and other sessions, may be reading or walking at the same moment. Everything about the copy itself is unchanged from before the split; see `run_against_empty_tree` for why each leg of it is in the list.
    """
    with harness.temp_dir() as tmp:
        shutil.copytree(ROOT / "scripts", tmp / "scripts", symlinks=True)
        (tmp / ".ci").mkdir(parents=True, exist_ok=True)
        shutil.copytree(ROOT / ".ci" / "scripts", tmp / ".ci" / "scripts", symlinks=True)
        for optional in ("config", "rediacc_ci"):
            source = ROOT / ".ci" / optional
            if source.is_dir():
                shutil.copytree(source, tmp / ".ci" / optional, symlinks=True)
        # The literal registry's TypeScript face is runtime, like `.ci/config` above: gates import it by relative source path (`../../packages/shared/src/config/well-known.generated.js`), so without it check-external-links.ts died with MODULE_NOT_FOUND before it could refuse the empty tree (PR #591, run on 87f8806fd).
        registry = pathlib.Path("packages/shared/src/config/well-known.generated.ts")
        (tmp / registry).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / registry, tmp / registry)
        # node_modules resolution walks upward from the script, so link the real one in; the point of the fixture is an empty SOURCE tree, not a broken runtime.
        (tmp / "node_modules").symlink_to(ROOT / "node_modules")
        yield tmp


def run_in_tree(tmp: pathlib.Path, script: str) -> harness.RunResult:
    """Execute `script` (repo-relative) inside an ALREADY-BUILT `empty_tree_fixture` copy.

    Split out from `run_against_empty_tree` so a case that plants a probe into the copy first can run against that SAME copy rather than a second, freshly-built one that never saw the plant.

    `CI=true` on purpose: a gate is being judged on what it does IN CI, and some deliberately soften to a warning locally.
    """
    env = {"CI": "true"}
    if script.startswith(".ci/rediacc_ci/"):
        # A PACKAGE MODULE, not a standalone entry point. The `.ci/scripts/quality/check_*.py`
        # entries below carry their own `_cipath` hop and need nothing; a module under the
        # package imports `rediacc_ci` directly and is reached through PYTHONPATH the way
        # `package.json` reaches it, so the fixture has to say so rather than inherit it.
        env["PYTHONPATH"] = ".ci"
        env["PYTHONDONTWRITEBYTECODE"] = "1"
    if script.endswith(".sh"):
        argv = [harness.require_tool("bash", "install bash"), script]
    elif script.endswith(".py"):
        argv = [harness.require_tool("python3", "install python3"), script]
    else:
        # The else-branch used to be the ONLY alternative to `.sh`, which silently resolved any new language to `scripts/<path>` and failed as a stale-registry error rather than as an unsupported one -- the first `.py` entry hit exactly that. Two homes, in step with the twin and with `registry_path` above: after W9 P2 a `.ts` validator lives under `scripts/gates/`. Resolved
        # against the COPY, not the repo, because that is what this process will execute. Fixing only `registry_path` and leaving this on the old home is exactly what broke `test_validator_rejects_empty_tree` here on 2026-09-09 while the twin passed -- one resolver moved and its pair did not.
        rel = "scripts/gates/%s" % script
        if not (tmp / rel).is_file():
            rel = "scripts/%s" % script
        argv = [
            harness.require_tool("npx", "install node; tsx is resolved through npx"),
            "tsx",
            rel,
        ]
    return harness.run(argv, cwd=tmp, env=env, timeout=600)


def run_against_empty_tree(script: str) -> harness.RunResult:
    """Execute `script` with the tooling trees copied into an otherwise empty directory, so every `__dirname/../packages/...` and `__dirname/../private/...` lookup resolves to nothing.

    COPYING (rather than deleting the real trees) is what makes this safe to run against a working tree holding other sessions' uncommitted work.

    `.ci/scripts` IS IN THE COPY LIST, and it is not a convenience: without it the harness could only ever test `scripts/*.ts`, which excluded about thirty shell gates -- and the worst real instance of a vacuous gate lived in one of them (`.ci/scripts/private/run-renet.sh` used to exit 0, silently taking govulncheck, deadcode and golangci-lint with it).

    `.ci/rediacc_ci` IS ALSO IN IT, and that one is load-bearing in a subtler way. The CI programs are moving into that Python package, so gates start with `import rediacc_ci`. Copy only `scripts/` and `config/` and every one of them dies in here with `ModuleNotFoundError` -- which arrives as a NON-ZERO EXIT AND A MESSAGE ABOUT A MISSING INPUT, i.e. indistinguishable from the gate
    correctly rejecting an empty tree. This harness would then report every such gate as healthy while testing nothing about it. `test_fixture_can_import_package` is the control that keeps that line honest.
    """
    with empty_tree_fixture() as tmp:
        return run_in_tree(tmp, script)


def registry_verdict(script: str, needle: str, tmp: pathlib.Path | None = None) -> str | None:
    """None when `script` correctly rejects an empty tree, else why not.

    A SEPARATE FUNCTION so `test_harness_catches_a_vacuous_validator` can drive the identical code path against a planted validator instead of a lookalike. `tmp`, when given, is an already-built `empty_tree_fixture` copy the caller already planted a probe into; omitted, a fresh empty tree is built and torn down just for this one call.
    """
    result = run_in_tree(tmp, script) if tmp is not None else run_against_empty_tree(script)
    if result.rc == 0:
        return "%s exited 0 on an EMPTY tree -- it asserts nothing (vacuous gate)\n%s" % (
            script,
            harness.render_output(result),
        )
    # Case-insensitive: the diagnostic must be about the missing input.
    if needle.lower() not in result.combined.lower():
        return (
            "%s failed on an empty tree, but its message never mentions '%s' -- it may be "
            "crashing for an unrelated reason\n%s" % (script, needle, harness.render_output(result))
        )
    return None


def registry_path(script: str) -> pathlib.Path:
    """Where a registry entry's file lives.

    `.sh` and `.py` are repo-root-relative. A `.ts` lives under `scripts/gates/` OR `scripts/`, and BOTH are tried in step with the twin: W9 P2 moved 125 gate bodies into `scripts/gates/` on 2026-09-09 while this resolver hard-coded the old home, so every moved validator read as a stale registry entry -- a staleness check reporting staleness it had caused itself. Trying both is not
    a weakening; an entry present in NEITHER still resolves to the `scripts/` path and fails, which is the real finding.
    """
    if script.endswith((".sh", ".py")):
        return ROOT / script
    gated = ROOT / "scripts" / "gates" / script
    return gated if gated.is_file() else ROOT / "scripts" / script


# ---------------------------------------------------------------------------


def test_fixture_can_import_package(gate):
    """THE COPY LIST IS AN INPUT TO EVERY GATE RUN IN HERE, so it needs a control of its own.

    `import rediacc_ci` must work INSIDE the fixture; if it does not, a gate that uses the package fails here for a reason that has nothing to do with what the gate asserts, and that failure looks exactly like the empty-tree rejection this file is built to observe.

    RED-THEN-GREEN, run in that order rather than assumed: delete the `rediacc_ci` leg of the copy list in `empty_tree_fixture` and this case goes red with `ModuleNotFoundError: No module named 'rediacc_ci'`.

    The probe is planted under `.ci/scripts/` specifically because that is a directory the fixture copies -- a probe outside the copy list could not be run in there at all. It is planted into the COPY, not the real tree: `empty_tree_fixture` builds the tree first, the probe is written into that tmp directory, and both vanish together when the `with` block exits, so a killed run
    strands an orphaned tmp directory (already swept by `rediacc_ci.runtmp`) rather than an untracked file in the real, tracked `.ci/scripts/`. And it must resolve to the fixture's OWN copy of the package rather than the repo's, or the case would stay green with the copy-list leg deleted; hence the last assertion.
    """
    probe_rel = ".ci/scripts/rediacc-ci-import-probe.py"
    with empty_tree_fixture() as tmp:
        (tmp / probe_rel).write_text(
            "import importlib\nimport os\nimport sys\n\n"
            "sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))\n"
            'mod = importlib.import_module("rediacc_ci")\n'
            'print("imported rediacc_ci from " + str(mod.__file__))\n',
            encoding="utf-8",
        )
        result = run_in_tree(tmp, probe_rel)
    if result.rc != 0:
        gate.log_fail(
            "a gate run inside the fixture cannot import rediacc_ci (exit %d) -- add .ci/rediacc_ci to the copy list in run_against_empty_tree"
            % result.rc,
            result,
        )
    gate.assert_contains(
        result.combined, "imported rediacc_ci from", "the probe must report the package it loaded"
    )
    # It must be the COPY. If this ever resolved to the repo root the case would be green with the copy-list leg deleted, which is the vacuity this whole file exists to police.
    gate.assert_not_contains(
        result.combined,
        str(ROOT / ".ci" / "rediacc_ci"),
        "the fixture must import its OWN copy of the package, not the repo's",
    )
    gate.log_pass("a gate run inside the empty-tree fixture can import rediacc_ci")


def test_fetch_retry_reads_every_file_type(gate):
    """PER-FILE-TYPE BLINDNESS: absence of matches is indistinguishable from success.

    `check:ci-fetch-retry` shipped 2026-09-01 reusing `run_blocks` from `check_dockerfile_mirror_resilience.py` -- a parser for Dockerfile RUN instructions -- over a corpus that is mostly shell. Measured: 25 blocks for the Dockerfile, ZERO for any `.sh`. It printed "551 file(s) scanned" and reported the tree clean while four real unretried fetches sat in `.devcontainer` shell
    scripts inside its own corpus. Every one of its ten controls passed, because they all fed it Dockerfile text.

    NOT the same claim as the REGISTRY check: that one proves a validator fails on an EMPTY tree, this proves it can SEE each kind of file it claims to read.

    DRIVEN THROUGH THE PARSER, not through a planted file. The gate's corpus comes
    from `git ls-files`, deliberately, so a fixture written to disk is invisible
    and a plant-based version of this control passes vacuously. That was the first cut, and it failed here rather than in CI.
    """
    python3 = harness.require_tool("python3", "install python3")
    program = (
        "import sys, os\n"
        "sys.path.insert(0, os.path.join(sys.argv[1], '.ci'))\n"
        "from rediacc_ci.quality import fetch_retry as G\n"
        "bare = 'curl -fsSL -o /tmp/x.tgz https://example.com/x.tgz'\n"
        "retried = 'curl -fsSL --retry 5 -o /tmp/x.tgz https://example.com/x.tgz'\n"
        "if len(G.logical_blocks(bare + chr(10), is_dockerfile=False)) == 0:\n"
        "    sys.exit('shell yields ZERO blocks; the parser is blind to it')\n"
        "if len(G.offences_in(bare, is_dockerfile=False)) != 1:\n"
        "    sys.exit('a bare shell fetch was not reported')\n"
        "if len(G.offences_in(retried, is_dockerfile=False)) != 0:\n"
        "    sys.exit('a retried shell fetch was wrongly reported')\n"
        "if len(G.offences_in('RUN ' + bare, is_dockerfile=True)) != 1:\n"
        "    sys.exit('the Dockerfile path stopped working')\n"
    )
    result = harness.run([python3, "-c", program, str(ROOT)], cwd=ROOT, timeout=300)
    if result.rc != 0:
        gate.log_fail(
            "fetch-retry gate cannot read shell scripts: %s"
            % (result.err.strip() or result.out.strip())
        )
    gate.log_pass("fetch-retry gate reads shell, not just Dockerfiles (both directions)")


def test_sharedselftestcases_can_fail(gate):
    """THE SHARED CONTROL PROVIDER, proved capable of going false.

    `scripts/lib/shrink-only-baseline.ts` exports `sharedSelftestCases()`, and NINE gates run its cases as their own controls. Nothing proved those cases can go false: if the provider ever returned an all-passing set -- a refactor that stubs `baselineAdditions`, a short-circuit -- all nine gates would keep printing PASS while asserting nothing, at once.

    THE PLANT IS ON THE FUNCTION THE CASES ARE COMPUTED FROM, not on the cases: a provider that hardcoded `ok: true` would survive any assertion about its shape. It lands in a COPY of `scripts/` (`empty_tree_fixture`), not the real, tracked file: `guard` is read from the copy, the mutated `work` and the importing `probe` are written into that same copy, and `node_modules`
    resolves from there exactly as it does for every other case run through `run_in_tree`.
    """
    npx = harness.require_tool("npx", "install node; tsx is resolved through npx")
    with empty_tree_fixture() as tmp:
        guard = tmp / "scripts" / "lib" / "shrink-only-baseline.ts"
        work = tmp / "scripts" / "shrink-only-baseline-fixture.ts"
        probe = tmp / "scripts" / "shared-cases-probe.ts"
        source = guard.read_text(encoding="utf-8")
        needle = "export const baselineAdditions = ("
        if needle not in source:
            gate.log_fail(
                "CONTROL COULD NOT PLANT: %s no longer spells baselineAdditions as an "
                "exported arrow, so the mutation would leave the file unchanged"
                % paths.relative_to_root(guard, root=tmp)
            )
        work.write_text(
            source.replace(
                needle,
                "export const baselineAdditions = ((..._a: unknown[]) => [])  as unknown as "
                "typeof _unused_orig; const _unused_orig = (",
                1,
            ),
            encoding="utf-8",
        )
        # PROVE THE PLANT LANDED. A no-op substitution produces an identical file and the control then passes against unmutated source -- a green that proves nothing.
        if work.read_text(encoding="utf-8") == source:
            gate.log_fail("CONTROL COULD NOT PLANT: the mutation left the guard unchanged")
        probe.write_text(
            'import { sharedSelftestCases } from "./%s";\n'
            "const c = sharedSelftestCases();\n"
            "console.log(`n=${c.length} failing=${c.filter((x) => !x.ok).length}`);\n"
            % work.name[: -len(".ts")],
            encoding="utf-8",
        )
        result = harness.run([npx, "tsx", str(probe)], cwd=tmp, timeout=600)
    if result.rc != 0:
        gate.log_fail(
            "the shared-cases probe did not run (exit %d) -- this meta-control asserts nothing"
            % result.rc,
            result,
        )
    gate.assert_not_contains(
        result.combined,
        "failing=0",
        "sharedSelftestCases() must go FALSE when its computation is broken",
    )
    gate.assert_not_contains(
        result.combined, "n=0", "an empty case set would make all nine consumers vacuous"
    )
    gate.log_pass("sharedSelftestCases() reports failures when its computation is broken")


def test_runcontrols_can_fail(gate):
    """THE SHARED-HARNESS META-CONTROL.

    `scripts/lib/controls.ts` `runControls()` is the one loop 35 gates are being moved onto, which makes it a shared point of failure: if it ever passes silently, every gate on it goes blind AT ONCE. So the harness must be proved capable of failing before anything depends on it, and that proof lives here rather than in the harness's own selftest, where a broken harness would be
    grading itself.

    Three assertions, because two of them are the ways this could go quietly wrong: a failing case must return non-zero, an all-passing set must return zero (or the "proof" is satisfied by a function that always fails), and an EMPTY set must return non-zero (a case-builder that silently returns [] would otherwise get a clean 0).

    The fixture lands in a COPY of `scripts/` (`empty_tree_fixture`), not the real, tracked tree.
    """
    npx = harness.require_tool("npx", "install node; tsx is resolved through npx")
    with empty_tree_fixture() as tmp:
        fixture = tmp / "scripts" / "controls-harness-fixture.ts"
        fixture.write_text(
            "import { runControls } from './lib/controls.js';\n"
            "const planted = runControls([\n"
            "  { name: 'this one passes', ok: true },\n"
            "  { name: 'THE PLANT: this one must be counted', ok: false, detail: 'planted' },\n"
            "]);\n"
            "const clean = runControls([{ name: 'this one passes', ok: true }]);\n"
            "const empty = runControls([]);\n"
            "console.log(`planted=${planted} clean=${clean} empty=${empty}`);\n",
            encoding="utf-8",
        )
        result = harness.run([npx, "tsx", str(fixture)], cwd=tmp, timeout=600)
    if result.rc != 0:
        gate.log_fail(
            "the controls-harness fixture did not run (exit %d) -- the meta-control asserts nothing"
            % result.rc,
            result,
        )
    gate.assert_contains(
        result.combined, "planted=1", "runControls must COUNT a failing control, not pass it"
    )
    gate.assert_contains(
        result.combined, "clean=0", "runControls must return 0 when every control passes"
    )
    gate.assert_contains(
        result.combined, "empty=1", "an empty control set verified nothing and must not return 0"
    )
    gate.assert_contains(
        result.combined, "THE PLANT", "the failing control's name must reach the operator"
    )
    gate.log_pass("runControls counts a planted failure, an empty set, and a clean set")


def test_harness_catches_a_vacuous_validator(gate):
    """CONTROL: prove this file can FAIL.

    A synthetic validator that ignores its input and exits 0 -- the exact shape of the bugs being policed -- must be reported. Without this, a harness that silently never asserts would look identical to a clean run. It lands in a COPY of `scripts/` (`empty_tree_fixture`), not the real, tracked tree: `registry_verdict` is handed that same copy so it runs the planted fixture rather
    than building (and finding nothing in) a second one.
    """
    name = "gate-anti-vacuity-fixture.ts"
    with empty_tree_fixture() as tmp:
        (tmp / "scripts" / name).write_text(
            'console.log("locale check passed");\nprocess.exit(0);\n', encoding="utf-8"
        )
        why = registry_verdict(name, "locale", tmp=tmp)
    if why is None:
        gate.log_fail(
            "harness must reject a validator that exits 0 on an empty tree, and it did not"
        )
    gate.assert_contains(str(why), "asserts nothing", "failure message must name the vacuity")
    gate.log_pass("harness catches a vacuous validator (control case)")


def test_registry_is_not_empty(gate):
    """Control for this file itself: an empty registry would make every assertion below vacuous -- the precise failure mode being policed."""
    if not REGISTRY:
        gate.log_fail("REGISTRY is empty -- this meta-gate would assert nothing")
    gate.log_pass("registry holds %d validator(s)" % len(REGISTRY))


def test_registry_entries_exist(gate):
    stale = [script for script, _needle in REGISTRY if not registry_path(script).is_file()]
    if stale:
        for script in stale:
            gate.log_error(
                "registry names %s, which does not exist -- the registry has gone stale"
                % paths.relative_to_root(registry_path(script))
            )
        gate.log_fail("%d registry entr(y/ies) name a file that is not there" % len(stale))
    gate.log_pass("every registered validator exists (%d)" % len(REGISTRY))


def test_validator_rejects_empty_tree(gate):
    """THE REGISTRY LOOP, one case rather than one per entry, and the difference is only in the report: every entry is driven and every failure is named, instead of the twin's exit-on-first."""
    if not REGISTRY:
        gate.log_fail("REGISTRY is empty, so this loop compared nothing")
    problems = []
    for script, needle in REGISTRY:
        if not registry_path(script).is_file():
            # Named rather than skipped. A registry entry pointing at a missing file has NOT been checked, and `test_registry_entries_exist` above is the case that owns that finding -- but folding it into "fine" here would let this loop report a clean sweep over a short corpus.
            problems.append(
                "%s: the registered file does not exist, so it was NOT checked" % script
            )
            continue
        why = registry_verdict(script, needle)
        if why:
            problems.append(why)
    if problems:
        for problem in problems:
            gate.log_error(problem)
        gate.log_fail(
            "%d of %d registered validator(s) do not reject an empty tree"
            % (len(problems), len(REGISTRY))
        )
    gate.log_pass("all %d registered validator(s) reject an empty tree" % len(REGISTRY))


def test_the_registry_names_no_validator_twice(gate):
    """WHAT REPLACED THE TWO-REGISTRY EQUALITY, and it is a weaker claim honestly stated.

    While the twin existed this case compared the two hand-maintained arrays, because a validator dropped from one still looked covered by the other. The twin is retired, so that hazard is gone with the second list and nothing is left to compare against. What the single surviving list can still get wrong on its own is a DUPLICATE: the same script registered twice, once with a
    needle that is still current and once with one that has rotted. Both rows drive the same gate, the stale needle is answered by the live diagnostic, and the sweep above reports a clean pass over a registry that is quietly one entry shorter than it reads. Set size against row count catches that, and it needs no second source.
    """
    scripts = [script for script, _needle in REGISTRY]
    duplicates = sorted({name for name in scripts if scripts.count(name) > 1})
    if duplicates:
        gate.log_fail(
            "%d validator(s) are registered more than once (%s), so the sweep above drives "
            "fewer distinct gates than the registry appears to name."
            % (len(duplicates), duplicates)
        )
    gate.log_pass("all %d registered validator(s) are distinct" % len(scripts))
