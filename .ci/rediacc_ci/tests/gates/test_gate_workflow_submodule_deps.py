"""Both directions of the restricted-submodule rule in `.ci/rediacc_ci/quality/workflow_submodule_deps.py` (PLAN-sma-foundation.md SF3).

THE RULE. private/ai-lab holds the private scenario suite, so only the jobs on `RESTRICTED["private/ai-lab"]` may read it: their App token names `ai-lab`, and every other job that inits submodules skips it explicitly (`git config --global submodule.private/ai-lab.update none` before the checkout, or `-c submodule.private/ai-lab.update=none` on a pathless `git submodule update`). An App token with no `repositories:` is scoped to every repository the App is installed on, so it grants ai-lab too.

WHY BOTH DIRECTIONS. A rule that only refuses an unlisted grant passes a listed job whose token lacks ai-lab, and that job fails its checkout on GitHub with "Repository not found" while every local run is green. A rule that only checks listed jobs lets the suite leak into fifty jobs. Each refusal below has a sibling case the rule must admit, and the real workflow tree is judged with a planted grant so the green on the tree is a green that could have been red.
"""

import json
import os
import pathlib
import re
import subprocess
import sys

from rediacc_ci import paths
from rediacc_ci.quality import workflow_submodule_deps as wsd
from rediacc_ci.tests.gates import harness
from rediacc_ci.well_known import GH_ORIGIN, RENET_REPO

AI_LAB = "private/ai-lab"
REPOS = {AI_LAB: "ai-lab", "private/renet": "renet"}
ALLOW = {
    AI_LAB: {
        "fx.yml:listed": "fixture: a job that reads the suite",
        "dedicated.yml:*": "fixture: a workflow that exists for the suite",
    }
}
CHECKOUT = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"
SKIP = f"git config --global submodule.{AI_LAB}.update none"


def token(repos: str | None) -> str:
    lines = ["      - uses: ./.github/actions/app-token", "        id: app-token", "        with:"]
    lines.append("          client-id: x")
    if repos is not None:
        lines.append(f"          repositories: {repos}")
    return "\n".join(lines)


def checkout(submodules: str | None = "true") -> str:
    lines = [f"      - uses: {CHECKOUT}"]
    if submodules is not None:
        lines += ["        with:", f"          submodules: {submodules}"]
    return "\n".join(lines)


def run(cmd: str) -> str:
    return f"      - run: {cmd}"


def workflow(job: str, *steps: str) -> str:
    return f"jobs:\n  {job}:\n    runs-on: ubuntu-slim\n    steps:\n" + "\n".join(steps) + "\n"


def judge(root: pathlib.Path, name: str, text: str):
    path = root / name
    path.write_text(text, encoding="utf-8")
    findings, _shape = wsd.restricted_scan([path], ALLOW, REPOS)
    return findings


def joined(findings) -> str:
    return "\n".join(f"{wf}: {job}: {why}" for wf, job, why in findings)


def test_unlisted_job_with_ai_lab_token_is_refused(gate):
    gate.log_test("an ai-lab grant in a job off the allow-list fails, naming the job")
    with harness.temp_dir() as root:
        found = judge(
            root,
            "fx.yml",
            workflow("other", token("console,renet,ai-lab"), run(SKIP), checkout()),
        )
        gate.assert_eq(len(found), 1, "one finding for the unlisted grant")
        gate.assert_contains(joined(found), "other", "names the job")
        gate.assert_contains(joined(found), "grants ai-lab", "names the grant")
    gate.log_pass("an unlisted job whose token names ai-lab is refused")


def test_unlisted_job_with_unscoped_token_is_refused(gate):
    gate.log_test("a token with no repositories: list grants every installed repo, ai-lab included")
    with harness.temp_dir() as root:
        found = judge(root, "fx.yml", workflow("other", token(None), run("echo hi")))
        gate.assert_eq(len(found), 1, "one finding for the unscoped token")
        gate.assert_contains(joined(found), "no repositories:", "says why the grant is implied")
    gate.log_pass("an unscoped App token off the allow-list is refused")


def test_listed_job_without_ai_lab_token_is_refused(gate):
    gate.log_test("a listed job whose token lacks ai-lab fails: its checkout cannot read the suite")
    with harness.temp_dir() as root:
        found = judge(root, "fx.yml", workflow("listed", token("console,renet"), checkout()))
        gate.assert_eq(len(found), 1, "one finding for the missing grant")
        gate.assert_contains(joined(found), "lacks ai-lab", "names the missing grant")
    gate.log_pass("a listed job whose token lacks ai-lab is refused")


def test_listed_job_that_skips_ai_lab_is_refused(gate):
    gate.log_test("a listed job that skips ai-lab contradicts its own allow-list entry")
    with harness.temp_dir() as root:
        found = judge(
            root,
            "fx.yml",
            workflow("listed", token("console,ai-lab"), run(SKIP), checkout()),
        )
        gate.assert_eq(len(found), 1, "one finding for the contradiction")
        gate.assert_contains(joined(found), "skips private/ai-lab", "names the skip")
    gate.log_pass("a listed job that skips ai-lab is refused")


def test_listed_job_with_ai_lab_token_is_admitted(gate):
    gate.log_test("CONTROL: a listed job with ai-lab in its token and a full checkout passes")
    with harness.temp_dir() as root:
        found = judge(root, "fx.yml", workflow("listed", token("console,renet,ai-lab"), checkout()))
        gate.assert_eq(joined(found), "", "a listed reader is admitted")
        found = judge(
            root, "dedicated.yml", workflow("anyjob", token("console,ai-lab"), checkout())
        )
        gate.assert_eq(joined(found), "", "a job of a whole-file entry is admitted")
    gate.log_pass("listed jobs, a whole-file entry included, are admitted")


def test_unlisted_checkout_must_skip_ai_lab(gate):
    gate.log_test("an unlisted submodule checkout without the skip fails; with it, it passes")
    with harness.temp_dir() as root:
        found = judge(root, "fx.yml", workflow("other", token("console,renet"), checkout()))
        gate.assert_eq(len(found), 1, "a checkout that would clone ai-lab is refused")
        gate.assert_contains(joined(found), SKIP, "the finding carries the fix")
        found = judge(
            root, "fx.yml", workflow("other", token("console,renet"), checkout("recursive"))
        )
        gate.assert_eq(len(found), 1, "submodules: recursive is the same checkout")
        found = judge(
            root, "fx.yml", workflow("other", token("console,renet"), checkout(), run(SKIP))
        )
        gate.assert_eq(len(found), 1, "a skip AFTER the checkout skips nothing")
        found = judge(
            root, "fx.yml", workflow("other", token("console,renet"), run(SKIP), checkout())
        )
        gate.assert_eq(joined(found), "", "a skip before the checkout is admitted")
        found = judge(root, "fx.yml", workflow("other", checkout(None), run("echo hi")))
        gate.assert_eq(joined(found), "", "a job with no submodules and no token is admitted")
    gate.log_pass("an unlisted checkout is refused until it skips ai-lab first")


def test_pathless_submodule_update_must_skip_ai_lab(gate):
    gate.log_test("a pathless git submodule update clones ai-lab unless told not to")
    with harness.temp_dir() as root:
        tok = token("console,renet")
        found = judge(root, "fx.yml", workflow("other", tok, run("git submodule update --init")))
        gate.assert_eq(len(found), 1, "a pathless update off the list is refused")
        cmd = f"git -c submodule.{AI_LAB}.update=none submodule update --init --depth 1"
        found = judge(root, "fx.yml", workflow("other", tok, run(cmd)))
        gate.assert_eq(joined(found), "", "the -c skip on the same command is admitted")
        cmd = "git submodule update --init --depth 1 private/renet"
        found = judge(root, "fx.yml", workflow("other", tok, run(cmd)))
        gate.assert_eq(joined(found), "", "a targeted update of another submodule is admitted")
        cmd = f"git submodule update --init {AI_LAB}"
        found = judge(root, "fx.yml", workflow("other", tok, run(cmd)))
        gate.assert_eq(len(found), 1, "a targeted update of ai-lab off the list is refused")
    gate.log_pass("pathless and targeted updates are judged by what they clone")


def test_a_program_that_inits_submodules_must_skip_ai_lab(gate):
    gate.log_test("a module, a script or an npm key that runs the update is judged like the step")
    tok = token("console,renet")
    python = 'subprocess.run(["git", "submodule", "update", "--init", "--recursive", "private/"])'
    # (program body, repo path, the step that starts it, whether it clones ai-lab)
    cases = [
        (python, ".ci/rediacc_ci/x/init.py", "python3 -m rediacc_ci.x.init --output o", True),
        (python, ".ci/rediacc_ci/y/__main__.py", "python3 -m rediacc_ci.y", True),
        (python, "scripts/init.py", "python3 scripts/init.py", True),
        ("run('git', ['submodule', 'update', '--init']);", "scripts/a.ts", "npm run init", True),
        (
            'run(["git", "submodule", "update", "--init", sub])',
            "scripts/b.py",
            "scripts/b.py",
            True,
        ),
        ("git submodule update --init", "scripts/c.sh", "bash scripts/c.sh", True),
        (python.replace("private/", "private/renet"), "scripts/d.py", "scripts/d.py", False),
        (
            python.replace('"git",', f'"git", "-c", "submodule.{AI_LAB}.update=none",'),
            "scripts/e.py",
            "scripts/e.py",
            False,
        ),
        ('"""Fix: git submodule update --init"""', "scripts/f.py", "scripts/f.py", False),
        ("# git submodule update --init", "scripts/g.sh", "bash scripts/g.sh", False),
        # The command as one string, handed to whatever runs it.
        (
            "execSync('git submodule update --init private/');",
            "scripts/h.ts",
            "npx tsx scripts/h.ts",
            True,
        ),
        (
            "execSync(`git submodule update --init ${sub}`, { stdio: 'inherit' });",
            "scripts/i.ts",
            "npx tsx scripts/i.ts",
            True,
        ),
        ('os.system("cd x && git submodule update --init")', "scripts/j.py", "scripts/j.py", True),
        (
            'subprocess.run(["bash", "-c", "git submodule update --init"])',
            "scripts/k.py",
            "scripts/k.py",
            True,
        ),
        (
            "execSync('git submodule update --init private/renet');",
            "scripts/l.ts",
            "npx tsx scripts/l.ts",
            False,
        ),
        (
            "console.error('Fix: git submodule update --init');",
            "scripts/m.ts",
            "npx tsx scripts/m.ts",
            False,
        ),
        ('log.error("git submodule update --init")', "scripts/n.py", "scripts/n.py", False),
    ]
    npm = {"init": "tsx scripts/a.ts"}

    def judged(root, *steps):
        wf = root / "fx.yml"
        wf.write_text(workflow("other", tok, *steps), encoding="utf-8")
        return wsd.restricted_scan([wf], ALLOW, REPOS, npm, root)[0]

    with harness.temp_dir() as root:
        for body, rel, command, clones in cases:
            program = root / rel
            program.parent.mkdir(parents=True, exist_ok=True)
            program.write_text(body + "\n", encoding="utf-8")
            gate.assert_eq(len(judged(root, run(command))), int(clones), f"{rel}: {body}")
            found = judged(root, run(SKIP), run(command))
            gate.assert_eq(joined(found), "", f"{rel} after the skip is admitted")
    gate.log_pass("a program's own submodule update is judged, and the skip answers it")


def test_ci_initialize_without_its_skip_is_refused(gate):
    gate.log_test("the real ci.yml turns red when the Initialize job loses its ai-lab skip")
    text = (wsd.WORKFLOWS / "ci.yml").read_text(encoding="utf-8")
    start = text.index("\n  initialize:")
    skip = text.index(SKIP, start)
    gate.assert_eq(
        skip < text.index("rediacc_ci.ci.initialize --output", start), True, "the skip comes first"
    )
    with harness.temp_dir() as root:
        planted = root / "ci.yml"
        planted.write_text(text[:skip] + "true" + text[skip + len(SKIP) :], encoding="utf-8")
        found, _ = wsd.restricted_scan([planted], wsd.RESTRICTED, REPOS, wsd.npm_scripts())
        gate.assert_eq([f[1] for f in found], ["initialize"], "only the Initialize job is refused")
    gate.log_pass("the Initialize job cannot lose its skip unseen")


def test_a_job_running_a_gate_that_reads_a_submodule_checks_it_out(gate):
    gate.log_test("a gate's traced submodule reads bind every job that runs it, in any workflow")
    subs = ["private/account", "private/renet", AI_LAB]
    lock = [
        {"id": "check:reads", "run": "npx tsx scripts/reads.ts", "paths": ["private/account"]},
        # Every unrestricted gitlink at once is a listing of the tree, not a read.
        {"id": "check:lists", "run": "npx tsx scripts/lists.ts", "paths": subs[:2]},
        {"id": "check:plain", "run": "npx tsx scripts/plain.ts", "paths": ["scripts"]},
    ]

    def judged(root, *steps):
        wf = root / "fx.yml"
        wf.write_text(workflow("other", checkout(None), *steps), encoding="utf-8")
        return wsd.gate_run_scan([wf], lock, subs)

    with harness.temp_dir() as root:
        for command in ("npm run check:reads", "npx tsx scripts/reads.ts"):
            found, runs = judged(root, run(command))
            gate.assert_eq((len(found), runs), (1, 1), f"{command} with no checkout is refused")
            gate.assert_contains(joined(found), "check:reads", "names the gate")
            update = run("git submodule update --init --depth 1 private/account")
            gate.assert_eq(judged(root, update, run(command))[0], [], "the checkout answers it")
        for command in ("npm run check:lists", "npm run check:plain"):
            gate.assert_eq(judged(root, run(command)), ([], 1), f"{command} reads no submodule")
    docs = wsd.WORKFLOWS / "quality-docs-proof.yml"
    text = docs.read_text(encoding="utf-8")
    real = json.loads(wsd.LOCK.read_text(encoding="utf-8"))
    gate.assert_eq(wsd.gate_run_scan([docs], real, wsd.submodule_paths())[0], [], "Docs Proof")
    line = "git submodule update --init --depth 1 private/account private/renet"
    gate.assert_contains(text, line, "a dispatch takes the submodules its proofs name")
    with harness.temp_dir() as root:
        planted = root / docs.name
        planted.write_text(text.replace(" -- --partial", ""), encoding="utf-8")
        found, _ = wsd.gate_run_scan([planted], real, wsd.submodule_paths())
        gate.assert_contains(joined(found), "check:ci-docs-proofs", "refused without --partial")
    gate.log_pass("a gate run is judged by its trace, and Docs Proof says when it is partial")


def test_an_event_bound_checkout_answers_only_the_same_event(gate):
    gate.log_test("a checkout only a dispatch runs leaves the pull-request run of the gate bare")
    subs = ["private/account", "private/renet"]
    lock = [{"id": "check:reads", "run": "npx tsx scripts/r.ts", "paths": subs[:1]}]
    push, pull = "github.event_name == 'push'", "github.event_name == 'pull_request'"
    update = run("git submodule update --init --depth 1 private/account")
    reads = run("npm run check:reads")
    # (the checkout's `if:`, the gate step's `if:`, whether the gate can run without the checkout)
    cases = [
        (None, None, 0),
        (push, None, 1),
        (push, push, 0),
        (push, push.replace("==", "!="), 1),
        (push, f"always() && {push}", 0),
        ("steps.x.outcome == 'success'", pull, 0),
        # `||` is either event: each alternative of the gate step needs the checkout.
        (push, f"{pull} || {push}", 1),
        (f"{pull} || {push}", push, 0),
        (f"{pull} || {push}", f"{push} || {pull}", 0),
        (f"{pull} || {push}", None, 1),
        (push, f"{push} && x || {push} && y", 0),
        (push.replace("==", "!="), pull, 0),
        (push.replace("==", "!="), f"{pull} || {push}", 1),
        (f"{push} || inputs.x", pull, 1),
        # What the rule cannot parse counts as not covered, unless both steps carry the same text.
        (f"({push} || {pull}) && x", push, 1),
        (push, f"({push} || {pull}) && x", 1),
        (f"({push} || {pull}) && x", f"({push} || {pull}) && x", 0),
        ("contains(github.event_name, 'push')", push, 1),
        ("'push' == github.event_name", push, 1),
    ]
    with harness.temp_dir() as root:
        wf = root / "fx.yml"
        for taken, needed, refused in cases:
            steps = [
                step + (f"\n        if: ${{{{ {condition} }}}}" if condition else "")
                for step, condition in ((update, taken), (reads, needed))
            ]
            wf.write_text(workflow("other", checkout(None), *steps), encoding="utf-8")
            found, _ = wsd.gate_run_scan([wf], lock, subs)
            gate.assert_eq(len(found), refused, f"checkout if {taken}, gate if {needed}")
    gate.log_pass("an event-bound checkout is not a checkout for the other events")


def test_a_checkout_of_another_submodule_is_no_checkout(gate):
    gate.log_test("a job holding only private/renet does not answer a read of private/account")
    subs = ["private/account", "private/renet", "private/elite"]
    lock = [
        {"id": "check:one", "run": "npx tsx scripts/one.ts", "paths": subs[:1]},
        {"id": "check:two", "run": "npx tsx scripts/two.ts", "paths": subs[:2]},
    ]
    update = "git submodule update --init --depth 1"
    with harness.temp_dir() as root:
        wf = root / "fx.yml"
        for gate_id, steps, missing in (
            ("check:one", [run(f"{update} private/renet")], "private/account"),
            ("check:one", [run(f"{update} private/account")], None),
            ("check:one", [run(update)], None),
            ("check:one", [run(f"{update} private/")], None),
            ("check:one", [checkout("true")], None),
            ("check:two", [run(f"{update} private/account")], "private/renet"),
            ("check:two", [run(f"{update} {sub}") for sub in subs[:2]], None),
        ):
            text = workflow("other", *steps, run(f"npm run {gate_id}"))
            wf.write_text(text, encoding="utf-8")
            found, _ = wsd.gate_run_scan([wf], lock, subs)
            gate.assert_eq(len(found), int(missing is not None), text)
            if missing:
                gate.assert_eq(found[0][2].endswith(f"read {missing}"), True, "names the lack")
        # The text walk judges the same way: the path a step names is the path it needs.
        for taken, refused in (("private/renet", 1), ("private/account", 0)):
            text = workflow(
                "other", run(f"{update} {taken}"), run("cat private/account/package.json")
            )
            wf.write_text(text, encoding="utf-8")
            gate.assert_eq(len(wsd.scan([wf], subs, {})[0]), refused, text)
    gate.log_pass("the submodule a job takes is compared with the one its gate reads")


def test_partial_is_accepted_only_on_a_gate_that_reads_the_flag(gate):
    gate.log_test("--partial replaces the checkout on every run of a gate that knows it")
    subs = ["private/account", "private/renet"]
    lock = [
        {
            "id": f"check:{name}",
            "run": f"npx tsx scripts/{name}.ts",
            "paths": subs[:1],
            "leaves": [f"scripts/{name}.ts"],
        }
        for name in ("knows", "ignores")
    ]
    flag = "--partial"
    with harness.temp_dir() as root:
        (root / "scripts").mkdir()
        knows = f"process.argv.includes('{flag}')\n"
        (root / "scripts/knows.ts").write_text(knows, encoding="utf-8")
        (root / "scripts/ignores.ts").write_text("process.exit(0)\n", encoding="utf-8")
        wf = root / "fx.yml"
        for command, refused in (
            (f"npm run check:knows -- {flag}", 0),
            (f"npx tsx scripts/knows.ts {flag}", 0),
            ("npm run check:knows", 1),
            (f"npm run check:knows && echo {flag}", 1),
            (f"npm run check:knows -- {flag} && npm run check:knows", 1),
            (f"npm run check:ignores -- {flag}", 1),
        ):
            wf.write_text(workflow("other", checkout(None), run(command)), encoding="utf-8")
            found, _ = wsd.gate_run_scan([wf], lock, subs, root)
            gate.assert_eq(len(found), refused, command)
    gate.log_pass("the flag is no way around the checkout for a gate that ignores it")


def test_gate_reading_ai_lab_in_an_unlisted_job_is_refused(gate):
    gate.log_test("a gate whose traced paths read private/ai-lab must run in a listed job")
    step = {"kind": "step", "workflow": ".github/workflows/fx.yml"}
    reader = {
        "id": "check:reads-suite",
        "paths": [f"{AI_LAB}/sim/run.ts"],
        "ci": {**step, "job": "other"},
    }
    found, judged = wsd.lock_readers([reader], ALLOW)
    gate.assert_eq(len(found), 1, "the unlisted reader is a finding")
    gate.assert_eq(judged, 1, "the one CI gate was judged")
    gate.assert_contains(joined(found), "check:reads-suite", "names the gate")
    gate.assert_contains(joined(found), "fx.yml:other", "names the allow-list key to add")
    listed = {**reader, "ci": {**step, "job": "listed"}}
    whole = {
        **reader,
        "ci": {"kind": "step", "workflow": ".github/workflows/dedicated.yml", "job": "x"},
    }
    lister = {"id": "check:lists", "lists": ["private"], "ci": {**step, "job": "other"}}
    renet = {"id": "check:renet", "paths": ["private/renet"], "ci": {**step, "job": "other"}}
    local = {"id": "check:local", "paths": [AI_LAB], "ci": {"kind": "local"}}
    found, judged = wsd.lock_readers([listed, whole, lister, renet, local], ALLOW)
    gate.assert_eq(
        joined(found), "", "listed readers, a listing, another submodule and a local gate pass"
    )
    gate.assert_eq(judged, 4, "the local-only gate is not judged")
    gate.log_pass("a gate reading the suite outside the allow-list is refused")


def test_real_lock_names_no_unlisted_reader(gate):
    gate.log_test("the real gate lock: every gate that reads private/ai-lab runs in a listed job")
    lock = json.loads(wsd.LOCK.read_text(encoding="utf-8"))
    found, judged = wsd.lock_readers(lock, wsd.RESTRICTED, wsd.submodule_paths())
    gate.assert_eq(judged > 300, True, "hundreds of CI gates are judged")
    gate.assert_eq(joined(found), "", "no unlisted job runs a gate that reads the suite")
    gate.log_pass("the real lock carries no unlisted reader")


def test_gitmodules_without_the_restricted_submodule_fails(gate):
    gate.log_test("a restricted path missing from .gitmodules is a broken rule, never a pass")
    text = '[submodule "private/renet"]\n\tpath = private/renet\n\turl = %s/%s.git\n' % (
        GH_ORIGIN,
        RENET_REPO,
    )
    repos, missing = wsd.restricted_repos(text, ALLOW)
    gate.assert_eq(missing, [AI_LAB], "the missing restricted path is reported")
    gate.assert_eq(repos, {}, "nothing is judged against a submodule that is not there")
    text += '[submodule "private/ai-lab"]\n\tpath = private/ai-lab\n\turl = https://github.com/rediacc/ai-lab.git\n'
    repos, missing = wsd.restricted_repos(text, ALLOW)
    gate.assert_eq(repos, {AI_LAB: "ai-lab"}, "the repository name comes from the url")
    gate.assert_eq(missing, [], "nothing is missing once it is registered")
    gate.log_pass("the rule refuses to run against a .gitmodules that lost the submodule")


def test_real_tree_is_clean_and_a_planted_grant_turns_it_red(gate):
    gate.log_test("the real workflows pass, and one planted ai-lab grant in them fails")
    workflows = sorted(wsd.WORKFLOWS.glob("*.yml"))
    gate.assert_eq(len(workflows) > 20, True, "the real workflow tree is visible")
    repos, missing = wsd.restricted_repos(
        (paths.from_root(".gitmodules")).read_text(encoding="utf-8"), wsd.RESTRICTED
    )
    gate.assert_eq(missing, [], ".gitmodules registers every restricted submodule")
    findings, shape = wsd.restricted_scan(workflows, wsd.RESTRICTED, repos)
    gate.assert_eq(joined(findings), "", "the real tree carries no restricted finding")
    gate.assert_eq(shape["skipping"] > 20, True, "dozens of jobs skip ai-lab explicitly")
    gate.assert_eq(shape["taking"] >= 1, True, "at least one listed job takes ai-lab")

    real = wsd.WORKFLOWS / "ci-quality.yml"
    text = real.read_text(encoding="utf-8")
    marker = "repositories: console,renet,account,elite,homebrew-tap\n"
    gate.assert_contains(text, marker, "the plant has a site in ci-quality.yml")
    with harness.temp_dir() as root:
        planted = root / "ci-quality.yml"
        planted.write_text(
            text.replace(marker, "repositories: console,renet,account,elite,homebrew-tap,ai-lab\n"),
            encoding="utf-8",
        )
        findings, _ = wsd.restricted_scan([planted], wsd.RESTRICTED, repos)
        gate.assert_eq(len(findings) > 0, True, "the planted grant is caught on the real file")
        gate.assert_contains(joined(findings), "grants ai-lab", "named as a grant")
    gate.log_pass("the real tree is green and turns red on a planted grant")


def test_real_gate_invocation_prints_its_shape(gate):
    gate.log_test("the gate by its real command exits 0 and prints the counts it judged")
    result = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.quality.workflow_submodule_deps"],
        check=False,
        cwd=paths.from_root("."),
        env={**os.environ, "PYTHONPATH": str(paths.from_root(".ci"))},
        capture_output=True,
        text=True,
        timeout=300,
    )
    gate.assert_exit(0, result, "the real gate is green on the real tree")
    gate.assert_contains(result.stdout, "skip private/ai-lab explicitly", "the shape line prints")
    gate.assert_contains(result.stdout, "allow-list", "the allow-list is printed every run")
    gate.log_pass("the real gate is green and prints its shape")


def test_expression_submodules_value_fails_closed(gate):
    gate.log_test(
        "a `${{ }}` submodules value may init submodules, so an unlisted job with one is refused"
    )
    with harness.temp_dir() as root:
        for value in ("${{ inputs.subs }}", "${{ matrix.subs }}", "'${{ inputs.subs }}'"):
            found = judge(
                root, "fx.yml", workflow("other", token("console,renet"), checkout(value))
            )
            gate.assert_eq(len(found), 1, f"{value} is read as possibly initing ai-lab")
            gate.assert_contains(joined(found), SKIP, "the finding carries the fix")
        found = judge(
            root,
            "fx.yml",
            workflow("other", token("console,renet"), run(SKIP), checkout("${{ inputs.subs }}")),
        )
        gate.assert_eq(joined(found), "", "an expression value after the skip is admitted")
        for value in ("false", "none"):
            found = judge(root, "fx.yml", workflow("other", checkout(value), run("echo hi")))
            gate.assert_eq(joined(found), "", f"submodules: {value} still counts as none")
    gate.log_pass("an expression submodules value fails closed; false and none stay none")


def test_quality_code_is_admitted_with_its_reason(gate):
    gate.log_test(
        "quality-code is on the real ai-lab allow-list, with the operator ruling as reason"
    )
    allow = wsd.RESTRICTED[AI_LAB]
    gate.assert_eq(
        wsd._allowed("ci-quality.yml", "quality-code", allow),
        "ci-quality.yml:quality-code",
        "quality-code is admitted",
    )
    gate.assert_contains(allow["ci-quality.yml:quality-code"], "ASKED:2026-12-14T04:59Z", "reason")
    gate.assert_contains(allow["ci-quality.yml:quality-code"], "npmrc", "reason names the reader")
    text = (paths.repo_root() / ".github/workflows/ci-quality.yml").read_text(encoding="utf-8")
    start = text.index("\n  quality-code:")
    # The job ends at the next key at job indent (any name), or at the end of the file.
    nxt = re.search(r"\n  [A-Za-z0-9_-]+:\n", text[start + 1 :])
    body = text[start : start + 1 + nxt.start()] if nxt else text[start:]
    gate.assert_not_contains(body, "\n  quality-content:", "the body is one job")
    gate.assert_contains(body, "homebrew-tap,ai-lab", "the quality-code token names ai-lab")
    gate.log_pass("quality-code is admitted and its token names ai-lab")
