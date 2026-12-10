#!/usr/bin/env python3
"""Control harness for block_gate_contract_edit (and, through `SHELL`, its shell half block_gate_contract_shell_write): agent/plans/PLAN-ciquick-gate-contract.md C2.

THE WORLD is a scratch checkout holding a small `scripts/ci-runner/manifest.ts` literal (one scoped gate, one whole-tree gate, one build node), its `gates.lock.json`, and a `.ci/policy/carry-exempt.json` with one kinded row and one row naming no kind. Every edit case names a file in it; every shell case runs with it as `cwd`.

Both directions, a floor of four each way, then each guard's DEFECT is planted in-process and at least one case must turn: a deny for each missing contract field (inputs, reuse kind, budget), an allow for a complete entry, an allow for an edit that touches no gate entry, a deny for stripping a gate's inputs, a deny for any edit-tool write to the lock, and a deny for a `sed -i` on the lock.

    test-block_gate_contract_edit.py
"""

import atexit
import json
import pathlib
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.guards import block_gate_contract_edit as guard

_ = _hookpath
WORLD = pathlib.Path(tempfile.mkdtemp(prefix="test-gate-contract-"))
atexit.register(shutil.rmtree, str(WORLD), True)

MANIFEST = WORLD / "scripts/ci-runner/manifest.ts"
LOCK = WORLD / "scripts/ci-runner/gates.lock.json"
EXEMPT = WORLD / ".ci/policy/carry-exempt.json"
FIXTURE = pathlib.Path(tempfile.mkdtemp(prefix="test-gate-contract-fixture-"))
atexit.register(shutil.rmtree, str(FIXTURE), True)
(FIXTURE / "scripts/ci-runner").mkdir(parents=True)

HEAD = """export const GATES: GateSpec[] = [
  {
    // a scoped gate
    id: 'check:ci-alpha',
    run: 'npm run check:ci-alpha',
    gate: true,
    paths: ['src/**'],
    pathsOrigin: 'declared',
    leaves: ['scripts/gates/check-alpha.ts'],
  },
  {
    id: 'check:ci-whole',
    run: 'npm run check:ci-whole',
    gate: true,
    leaves: ['scripts/gates/check-whole.ts'],
  },
  {
    id: 'build:thing',
    run: 'npm run build:thing',
    gate: false,
    leaves: ['tsc'],
  },
];
"""
ANCHOR = "];\n"
for p in (MANIFEST, LOCK, EXEMPT):
    p.parent.mkdir(parents=True, exist_ok=True)
MANIFEST.write_text(HEAD, encoding="utf-8")
LOCK.write_text(
    json.dumps([{"id": "check:ci-alpha", "gate": True}], indent=2) + "\n", encoding="utf-8"
)
EXEMPT.write_text(
    json.dumps(
        {
            "schema": 1,
            "exempt": [
                {
                    "id": "check:ci-envkind",
                    "reason": "reads the GitHub API with a token",
                    "kind": "network",
                },
                {"id": "check:ci-envnokind", "reason": "a row that names no kind"},
            ],
        }
    ),
    encoding="utf-8",
)


def entry(gid, *fields):
    body = "".join("    %s\n" % f for f in fields)
    return "  {\n    id: '%s',\n    run: 'npm run %s',\n%s    leaves: ['x.ts'],\n  },\n" % (
        gid,
        gid,
        body,
    )


def add(gid, *fields):
    return {
        "tool_name": "Edit",
        "tool_input": {
            "file_path": str(MANIFEST),
            "old_string": ANCHOR,
            "new_string": entry(gid, *fields) + ANCHOR,
        },
    }


def edit(old, new, path=MANIFEST, cwd=None):
    payload: dict = {
        "tool_name": "Edit",
        "tool_input": {"file_path": str(path), "old_string": old, "new_string": new},
    }
    if cwd is not None:
        payload["cwd"] = str(cwd)
    return payload


def write(path, content, cwd=None):
    payload: dict = {
        "tool_name": "Write",
        "tool_input": {"file_path": str(path), "content": content},
    }
    if cwd is not None:
        payload["cwd"] = str(cwd)
    return payload


SCOPED = ("gate: true,", "paths: ['src/**'],", "pathsOrigin: 'declared',")
STRIP = "    paths: ['src/**'],\n    pathsOrigin: 'declared',\n"
NEW_WHOLE = HEAD.replace(ANCHOR, entry("check:ci-w", "gate: true,") + ANCHOR)

CASES = [
    # --- refused: a new gate missing each part of the contract ---
    ("a new gate with no inputs", add("check:ci-new", "gate: true,"), True),
    (
        "a new env gate with no carry-exempt row",
        add("check:ci-envless", *SCOPED, "env: { T: 'v' },"),
        True,
    ),
    (
        "a new env gate whose row names no kind",
        add("check:ci-envnokind", *SCOPED, "env: { T: 'v' },"),
        True,
    ),
    ("a new slow gate with no budgetS", add("check:ci-slow", *SCOPED, "slow: true,"), True),
    ("an edit stripping a gate's only input", edit(STRIP, ""), True),
    (
        "a new gate with a double-quoted id and no inputs",
        edit(
            ANCHOR, '  {\n    id: "check:ci-dq",\n    run: "x",\n    gate: true,\n  },\n' + ANCHOR
        ),
        True,
    ),
    (
        "a new gate whose gate: true has no trailing comma",
        edit(ANCHOR, "  {\n    id: 'check:ci-nc',\n    run: 'x',\n    gate: true\n  },\n" + ANCHOR),
        True,
    ),
    (
        "a non-gate entry flipped to gate: true with no inputs",
        edit("    gate: false,\n", "    gate: true,\n"),
        True,
    ),
    ("a Write of a manifest whose new gate has no inputs", write(MANIFEST, NEW_WHOLE), True),
    (
        "an Edit of the generated lock",
        edit('"gate": true', '"gate": false', path=LOCK, cwd=WORLD),
        True,
    ),
    ("a Write of the generated lock", write(LOCK, "[]\n", WORLD), True),
    # #8192e353: a temp copy laid out like the registry is a fixture, not the registry.
    (
        "a Write of a temp tree's own lock",
        write(FIXTURE / "scripts/ci-runner/gates.lock.json", "[]\n", WORLD),
        False,
    ),
    (
        "a Write of a bare temp gates.lock.json",
        write(FIXTURE / "gates.lock.json", "[]\n", WORLD),
        False,
    ),
    (
        "a relative path to the lock judged from cwd",
        write("scripts/ci-runner/gates.lock.json", "[]\n", WORLD),
        True,
    ),
    # --- allowed: complete entries, and edits touching no gate's contract ---
    ("a new scoped gate", add("check:ci-ok", *SCOPED), False),
    (
        "a new gate declaring lists",
        add("check:ci-lists", "gate: true,", "lists: [''],", "pathsOrigin: 'traced',"),
        False,
    ),
    (
        "a new env gate with a kinded row",
        add("check:ci-envkind", *SCOPED, "env: { T: 'v' },"),
        False,
    ),
    (
        "a new slow gate with budgetS",
        add("check:ci-slowok", *SCOPED, "slow: true,", "budgetS: 120,"),
        False,
    ),
    ("a new non-gate build node with no inputs", add("build:other", "gate: false,"), False),
    (
        "an edit touching no gate entry (a comment)",
        edit("    // a scoped gate\n", "    // reworded\n"),
        False,
    ),
    (
        "an edit adding a path to an existing gate",
        edit("paths: ['src/**'],", "paths: ['src/**', 'lib/**'],"),
        False,
    ),
    (
        "an edit to the whole-tree gate's run",
        edit("check:ci-whole',\n    gate", "check:ci-whole -- --x',\n    gate"),
        False,
    ),
    (
        "a new double-quoted gate with inputs",
        edit(
            ANCHOR,
            '  {\n    id: "check:ci-dqok",\n    run: "x",\n    gate: true,\n    paths: ["src/**"],\n  },\n'
            + ANCHOR,
        ),
        False,
    ),
    (
        "a non-gate entry flipped to gate: true with inputs",
        edit(
            "    gate: false,\n    leaves: ['tsc'],",
            "    gate: true,\n    paths: ['src/**'],\n    leaves: ['tsc'],",
        ),
        False,
    ),
    (
        "an unrelated field edit of a compliant gate",
        edit("run: 'npm run check:ci-alpha',", "run: 'npm run check:ci-alpha -- --y',"),
        False,
    ),
    ("an Edit whose old_string is absent", edit("no such text", "x"), False),
    (
        "a Write of an ordinary file beside them",
        write(WORLD / "scripts/ci-runner/notes.md", "x"),
        False,
    ),
]


def shell(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(WORLD)}


PY_WRITE = "python3 -c \"open('scripts/ci-runner/manifest.ts','w').write('')\""
TRACE = "npx tsx scripts/ci-runner/path-trace.ts --gate check:ci-alpha --write"
COMMIT = "git commit -F /tmp/m -- scripts/ci-runner/manifest.ts scripts/ci-runner/gates.lock.json"
LEASE_COMMIT = "./run.sh worktree commit --msg /tmp/m -- package.json scripts/ci-runner/manifest.ts scripts/ci-runner/gates.lock.json"

SHELL = [
    ("sed -i on the lock", shell("sed -i 's/true/false/' scripts/ci-runner/gates.lock.json"), True),
    ("a redirect into the lock", shell("echo '[]' > scripts/ci-runner/gates.lock.json"), True),
    ("tee into the manifest", shell("echo x | tee -a scripts/ci-runner/manifest.ts"), True),
    ("perl -pi on the manifest", shell("perl -pi -e 's/a/b/' scripts/ci-runner/manifest.ts"), True),
    # #8192e353: a fixture tree's own lock is not the registry, though its tail is the same.
    (
        "a redirect into a temp tree's own lock",
        shell("echo '[]' > %s/scripts/ci-runner/gates.lock.json" % FIXTURE),
        False,
    ),
    ("a cp onto the lock", shell("cp /tmp/x.json scripts/ci-runner/gates.lock.json"), True),
    ("python code writing the manifest", shell(PY_WRITE), True),
    # #825d9a8d: a `>` in a comparison beside a print is not a redirect, so a read-only awk over the manifest passes while every write form stays refused.
    (
        "awk comparing NR beside a print reads the manifest",
        shell(
            "awk 'NR<3679 && /gen-manifest: region/ {if (NR>3) print NR}' scripts/ci-runner/manifest.ts"
        ),
        False,
    ),
    (
        "awk with a comparison in a print condition reads the manifest",
        shell("awk '{ if (NR > 5) print $0 }' scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "awk printing to the manifest",
        shell("awk '{print > \"scripts/ci-runner/manifest.ts\"}' /tmp/x"),
        True,
    ),
    (
        "awk redirecting to its own operand",
        shell("awk '{print > ARGV[1]}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "awk appending to the lock",
        shell("awk '{print >> FILENAME}' scripts/ci-runner/gates.lock.json"),
        True,
    ),
    (
        "awk piping a print over the manifest",
        shell("awk 'NR>1 {print | \"sh\"}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "awk system over the manifest",
        shell("awk 'NR>1 {system(\"x\")}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "awk -i inplace on the manifest",
        shell("awk -i inplace '{print}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "awk redirect after a comparison",
        shell("awk 'NR>5 {print > ARGV[1]}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "awk redirect after a regex with a semicolon",
        shell("awk '{print /;/ > ARGV[1]}' scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "sed -n reading a range of the manifest",
        shell("sed -n '3679,3700p' scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "perl -ne comparing beside a print",
        shell("perl -ne 'print if $. > 5' scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "python reading the manifest",
        shell("python3 -c \"print(len(open('scripts/ci-runner/manifest.ts').read()) > 5)\""),
        False,
    ),
    ("cat of the lock", shell("cat scripts/ci-runner/gates.lock.json"), False),
    ("grep in the manifest", shell("grep -n check:ci-alpha scripts/ci-runner/manifest.ts"), False),
    ("the lock generator", shell("npm run gen:gates-lock"), False),
    ("path-trace writing a traced set", shell(TRACE), False),
    ("git commit naming both", shell(COMMIT), False),
    # The lease commit route names paths to commit, as `git commit --` does; it writes neither file. Refused as "run.sh, unread" before (two writers, 2026-12-05).
    ("the lease commit route naming both", shell(LEASE_COMMIT), False),
    (
        "the lease commit route by project dir",
        shell('"$CLAUDE_PROJECT_DIR"/' + LEASE_COMMIT[2:]),
        False,
    ),
    (
        "the lease commit route, then a redirect",
        shell(LEASE_COMMIT + " && echo x > scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "the lease commit route, then sed -i",
        shell(LEASE_COMMIT + "; sed -i s/a/b/ scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "another run.sh verb naming the manifest",
        shell("./run.sh worktree land scripts/ci-runner/manifest.ts"),
        True,
    ),
    # Operator ruling 2026-12-07: a target behind a loop variable overwrote the manifest and corrupted the lock (allowed, rc 0, before the fix).
    (
        "a for loop redirecting onto both files",
        shell(
            "for f in manifest.ts gates.lock.json; do git show :scripts/ci-runner/$f > scripts/ci-runner/$f; done"
        ),
        True,
    ),
    (
        "a for loop copying onto the lock",
        shell("for f in gates.lock.json; do cp /tmp/x scripts/ci-runner/$f; done"),
        True,
    ),
    (
        "a copy onto an unknown name in the registry directory",
        shell("cp /tmp/x scripts/ci-runner/$f"),
        True,
    ),
    ("a redirect onto a braced unknown name", shell('echo x > "scripts/ci-runner/${f}"'), True),
    (
        "a redirect onto a substituted name",
        shell("echo x > scripts/ci-runner/$(echo manifest.ts)"),
        True,
    ),
    (
        "an unknown directory between the registry parts",
        shell("echo x > scripts/$d/manifest.ts"),
        True,
    ),
    (
        "a for loop over other names in the registry directory",
        shell("for f in a.txt b.txt; do echo x > scripts/ci-runner/$f; done"),
        False,
    ),
    (
        "a variable redirect into an unrelated directory",
        shell("for f in manifest.ts; do echo x > /tmp/$f; done"),
        False,
    ),
    ("an unknown variable redirect into /tmp", shell("echo x > /tmp/$f"), False),
    (
        "an assigned name in the registry directory",
        shell("f=notes.txt; echo x > scripts/ci-runner/$f"),
        False,
    ),
    ("an unknown name with another suffix", shell("echo x > scripts/ci-runner/$f.log"), False),
    (
        "a redirect of the lock elsewhere",
        shell("jq . scripts/ci-runner/gates.lock.json > /tmp/lock.json"),
        False,
    ),
    (
        "npx biome format of the manifest reads",
        shell("npx biome format scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "biome format piped to grep reads",
        shell("npx biome format scripts/ci-runner/manifest.ts | grep -c x"),
        False,
    ),
    (
        "biome lint of the lock reads",
        shell("npx biome lint scripts/ci-runner/gates.lock.json"),
        False,
    ),
    (
        "biome check without a write flag reads",
        shell("npx biome check scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "prettier --check of the manifest reads",
        shell("npx prettier --check scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "ruff format --check of the manifest reads",
        shell("ruff format --check scripts/ci-runner/manifest.ts"),
        False,
    ),
    ("ruff check without --fix reads", shell("ruff check scripts/ci-runner/manifest.ts"), False),
    (
        "biome format --write on the manifest",
        shell("npx biome format --write scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "biome check --write on the manifest",
        shell("npx biome check --write scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "biome check --fix on the lock",
        shell("npx biome check --fix scripts/ci-runner/gates.lock.json"),
        True,
    ),
    (
        "biome lint --apply on the manifest",
        shell("npx biome lint --apply scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "prettier --write on the manifest",
        shell("npx prettier --write scripts/ci-runner/manifest.ts"),
        True,
    ),
    ("ruff format on the manifest", shell("ruff format scripts/ci-runner/manifest.ts"), True),
    (
        "ruff check --fix on the manifest",
        shell("ruff check --fix scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "ruff --config before format writes",
        shell("ruff --config pyproject.toml format scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "ruff --config=X before format writes",
        shell("ruff --config=pyproject.toml format scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "ruff --cache-dir before format writes",
        shell("ruff --cache-dir /tmp/c format scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "ruff -o before check --fix writes",
        shell("ruff -o /tmp/o check --fix scripts/ci-runner/manifest.ts"),
        True,
    ),
    ("ruff with an unreadable verb writes", shell("ruff $V scripts/ci-runner/manifest.ts"), True),
    (
        "biome --config-path before format --write",
        shell("npx biome --config-path /tmp/b format --write scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "prettier --config before --write",
        shell("npx prettier --config /tmp/p.json --write scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "prettier --plugin before -w",
        shell("npx prettier --plugin x -w scripts/ci-runner/manifest.ts"),
        True,
    ),
    (
        "ruff --config before check reads",
        shell("ruff --config pyproject.toml check scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "ruff --config before format --check reads",
        shell("ruff --config pyproject.toml format --check scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "biome --config-path before format reads",
        shell("npx biome --config-path /tmp/b format scripts/ci-runner/manifest.ts"),
        False,
    ),
    (
        "prettier --config before --check reads",
        shell("npx prettier --config /tmp/p.json --check scripts/ci-runner/manifest.ts"),
        False,
    ),
]


def seam_failure_is_named():
    """Review 6a9b9cc1.2: when rediacc_ci.policy_paths cannot be imported, a new env gate is refused naming the broken seam, not misreported as a missing carry-exempt row. 0 on pass, 1 on fail."""

    def broken(_name, _root):
        raise ImportError("planted: no rediacc_ci")

    real = guard._policy_path
    guard._policy_path = broken
    try:
        after = HEAD.replace(
            ANCHOR, entry("check:ci-envkind", *SCOPED, "env: { T: 'v' },") + ANCHOR
        )
        what = guard._violation(HEAD, after, MANIFEST)
    finally:
        guard._policy_path = real
    ok = "planted: no rediacc_ci" in what and "no carry-exempt.json row" not in what
    print(
        "%s  a broken policy seam is named, not read as a missing row: %r"
        % ("ok  " if ok else "FAIL", what)
    )
    return 0 if ok else 1


def main():
    total = seam_failure_is_named()
    total += _edit_suite.judge(
        "block_gate_contract_edit", CASES, _edit_suite.Style(says="BLOCKED", width=58)
    )
    total += _edit_suite.judge(
        "block_gate_contract_shell_write",
        SHELL,
        _edit_suite.Style(says="BLOCKED", width=58, rc=True),
    )
    return _edit_suite.finish(total)


if __name__ == "__main__":
    sys.exit(main())
