#!/usr/bin/env python3
"""Control harness for block_deploy_target_without_row (and, through `SHELL`, its shell half block_deploy_target_without_row_shell): agent/plans/PLAN-cloud-inventory.md DI6.

THE WORLD is a scratch checkout holding a small `.ci/config/cloud-inventory.json` (a shared-region row naming `workers/account/wrangler.north.toml`, a cron row for its `17 * * * *`, a cron row for the workflow `.github/workflows/nightly.yml` at `0 1 * * *`, and an Enterprise company family row declaring `probe` against a matrix that requires `probe` of the kind), the two files those rows name, a `.template.` config, and a second world whose inventory has no family row. Every edit case names a file in it; every shell case runs with it as `cwd`.

Both directions, a floor of four each way, then each guard's DEFECT is planted in-process and at least one case must turn: a deny for a new wrangler config with no row, a new cron string with no row, a new `schedule:` entry with no row, a shell heredoc writing a wrangler config, and `enterprise add` with the family row stripped; an allow for each of those with its row present, a template config, and an unrelated edit.

    test-block_deploy_target_without_row.py
"""

import atexit
import json
import pathlib
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.guards import block_deploy_target_without_row as guard

_ = _hookpath
WORLD = pathlib.Path(tempfile.mkdtemp(prefix="test-deploy-target-"))
BARE = pathlib.Path(tempfile.mkdtemp(prefix="test-deploy-target-bare-"))
atexit.register(shutil.rmtree, str(WORLD), True)
atexit.register(shutil.rmtree, str(BARE), True)

NORTH = "workers/account/wrangler.north.toml"
NIGHTLY = ".github/workflows/nightly.yml"
BROKEN = "workers/account/wrangler.broken.toml"
BROKEN_TEXT = 'name = [\n[triggers]\ncrons = ["17 * * * *"]\n'
NOTED = "workers/account/wrangler.noted.toml"
NOTED_TEXT = 'name = "n"\nlabel = "9 9 9 9 9"\n\n[triggers]\ncrons = ["17 * * * *"]\n'
NORTH_TEXT = 'name = "acct-n"\n\n[triggers]\ncrons = ["17 * * * *"]\n'
NIGHTLY_TEXT = "name: Nightly\non:\n  schedule:\n    - cron: '0 1 * * *'\njobs: {}\n"
MATRIX = {
    "owner": {"kinds": ["shared-region", "enterprise-company", "cron"], "supplied_by": "the row"},
    "probe": {
        "kinds": ["shared-region", "enterprise-company"],
        "supplied_by": "P1",
        "params": ["route"],
    },
}
FAMILY = {
    "id": "enterprise-company:control-d1",
    "kind": "enterprise-company",
    "ref": {"family": "control-d1"},
    "owner": "tools/owner.py",
    "purpose": "the companies",
    "capabilities": {"probe": {"route": "/v1/health"}},
}
TARGETS = [
    {
        "id": "shared-region:north",
        "kind": "shared-region",
        "ref": {"region": "north"},
        "configs": [NORTH],
        "owner": "tools/owner.py",
        "purpose": "p",
    },
    FAMILY,
    {
        "id": "cron:%s#17 * * * *" % NORTH,
        "kind": "cron",
        "ref": {"config": NORTH, "cron": "17 * * * *"},
        "owner": "tools/owner.py",
        "purpose": "hourly",
    },
    {
        "id": "cron:%s#0 1 * * *" % NIGHTLY,
        "kind": "cron",
        "ref": {"workflow": NIGHTLY, "cron": "0 1 * * *"},
        "owner": NIGHTLY,
        "purpose": "nightly",
    },
]


def build(root, targets):
    files = {
        NORTH: NORTH_TEXT,
        NIGHTLY: NIGHTLY_TEXT,
        "workers/account/enterprise.template.toml": 'name = "account-__COMPANY__"\n',
        BROKEN: BROKEN_TEXT,
        NOTED: NOTED_TEXT,
        "tools/owner.py": "# owner\n",
        "run.sh": "#!/bin/sh\n",
        ".ci/config/cloud-inventory.json": json.dumps(
            {"schema": 1, "resources": [], "matrix": MATRIX, "targets": targets}, indent=1
        ),
    }
    for rel, text in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")


build(WORLD, TARGETS)
build(BARE, [t for t in TARGETS if t is not FAMILY])


def write(rel, content, root=WORLD):
    return {"tool_name": "Write", "tool_input": {"file_path": str(root / rel), "content": content}}


def edit(rel, old, new, root=WORLD):
    return {
        "tool_name": "Edit",
        "tool_input": {"file_path": str(root / rel), "old_string": old, "new_string": new},
    }


NEW_CONFIG = 'name = "acct-x"\n'
ADD_CRON = ('crons = ["17 * * * *"]', 'crons = ["17 * * * *", "0 4 * * *"]')
ADD_SCHEDULE = ("    - cron: '0 1 * * *'\n", "    - cron: '0 1 * * *'\n    - cron: '30 5 * * 1'\n")

CASES = [
    # --- refused ---
    (
        "a new wrangler config with no row",
        write("workers/proxy/wrangler.west.toml", NEW_CONFIG),
        True,
    ),
    (
        "a new private/account wrangler config with no row",
        write("private/account/wrangler.preview.toml", NEW_CONFIG),
        True,
    ),
    ("a new cron string with no row", edit(NORTH, *ADD_CRON), True),
    (
        "a Write replacing a config with an extra cron",
        write(NORTH, NORTH_TEXT.replace('"17 * * * *"]', '"17 * * * *", "*/5 * * * *"]')),
        True,
    ),
    ("a new schedule: entry with no row", edit(NIGHTLY, *ADD_SCHEDULE), True),
    (
        "a new workflow with a schedule and no row",
        write(
            ".github/workflows/weekly.yml", "on:\n  schedule:\n    - cron: '0 2 * * 0'\njobs: {}\n"
        ),
        True,
    ),
    # review 7e3a3bcd.2: a text that does not parse is scanned, never skipped.
    (
        "an edit leaving a config unparseable while adding a cron",
        write(NORTH, BROKEN_TEXT.replace('"17 * * * *"]', '"17 * * * *", "0 4 * * *"]')),
        True,
    ),
    (
        "a cron added to a config already unparseable on disk",
        edit(BROKEN, 'crons = ["17 * * * *"]', 'crons = ["17 * * * *", "0 5 * * *"]'),
        True,
    ),
    (
        "a NEW config that does not parse, spelling a cron (no before text, review 3e16e7cc.3)",
        write("workers/account/wrangler.fresh.toml", BROKEN_TEXT + 'crons = ["0 6 * * *"]\n'),
        True,
    ),
    # --- allowed ---
    (
        "an edit keeping the config's carried cron",
        edit(NORTH, 'name = "acct-n"', 'name = "acct-n"\nmain = "src/index.ts"'),
        False,
    ),
    ("a Write of the named config with its row", write(NORTH, NORTH_TEXT + "\n# note\n"), False),
    (
        "the workflow's carried schedule rewritten",
        edit(NIGHTLY, "name: Nightly", "name: Nightly run"),
        False,
    ),
    (
        "a template config",
        write(
            "workers/account/enterprise.template.toml",
            'name = "x"\n[triggers]\ncrons = ["1 1 * * *"]\n',
        ),
        False,
    ),
    ("a new template config", write("workers/proxy/proxy.template.toml", NEW_CONFIG), False),
    (
        "a workflow with no schedule",
        write(".github/workflows/plain.yml", "on:\n  push:\njobs: {}\n"),
        False,
    ),
    ("an unrelated edit", write("tools/notes.md", "x\n"), False),
    ("a config whose text does not parse", write(NORTH, "name = [\n"), False),
    (
        "an unparseable config keeping only its carried cron",
        write(NORTH, BROKEN_TEXT),
        False,
    ),
    # review 8ae913ed.1: a quoted five-field string that is no trigger is not "added" by an edit that only breaks the syntax.
    (
        "a parsed config broken without adding a trigger",
        edit(NOTED, 'name = "n"', 'name = [\n"n"'),
        False,
    ),
    ("an Edit whose old_string is absent", edit(NORTH, "no such text", "x"), False),
    # finding 8f0fa13c: only a real `schedule:` entry is a schedule; a comment or prose is not.
    (
        "a comment-only edit of a scheduled workflow",
        edit(NIGHTLY, "name: Nightly", "# balances them into 6 legs\nname: Nightly"),
        False,
    ),
    (
        "a comment spelling a cron entry",
        edit(NIGHTLY, "jobs: {}", "# - cron: '5 5 * * 5'\njobs: {}"),
        False,
    ),
    (
        "the carried cron moved to another place in the same workflow",
        write(
            NIGHTLY, 'name: Nightly\non:\n  push:\n  schedule:\n    - cron: "0 1 * * *"\njobs: {}\n'
        ),
        False,
    ),
    (
        "a carried cron moved to another workflow with no row",
        write(".github/workflows/moved.yml", NIGHTLY_TEXT),
        True,
    ),
]


def shell(cmd, root=WORLD):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(root)}


ADD_ROW = "PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target add global-service --ref config=workers/west/wrangler.toml --owner tools/owner.py --purpose west"
ADD_CRON_ROW = (
    "PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target add cron --ref config=%s --ref cron='0 4 * * *' --owner tools/owner.py --purpose p"
    % NORTH
)
MENTION_ROW = ADD_ROW.replace(
    "config=workers/west/wrangler.toml", "config=workers/other/wrangler.toml"
).replace("--purpose west", "--purpose workers/west/wrangler.toml")
OTHER_CRON_ROW = ADD_CRON_ROW.replace(
    "config=" + NORTH, "config=workers/account/wrangler.south.toml"
)
MENTION_CRON_ROW = ADD_CRON_ROW.replace("--ref cron='0 4 * * *'", "--ref cron='1 1 * * *'").replace(
    "--purpose p", "--purpose 'cron=0 4 * * *'"
)
DASHED_ROW = ADD_ROW.replace(" --ref config=", " -- x --ref config=")
MULTILINE_QUOTE = 'printf "a\n# x"; printf "    - cron: \'30 7 * * 1\'\\n" >> %s' % NIGHTLY
BACKSLASH_LINES = 'echo \\\n"a\n# x"; printf "    - cron: \'30 7 * * 1\'\\n" >> %s' % NIGHTLY
HEREDOC = "cat > workers/west/wrangler.toml <<'EOF'\nname = \"west\"\nEOF"

SHELL = [
    # --- refused ---
    ("a shell heredoc writing a wrangler config", shell(HEREDOC), True),
    (
        "a cp onto a new wrangler config",
        shell("cp /tmp/x.toml workers/proxy/wrangler.west.toml"),
        True,
    ),
    (
        "sed adding a cron to a carried config",
        shell('sed -i \'s/\\["17 \\* \\* \\* \\*"\\]/["17 * * * *", "0 4 * * *"]/\' %s' % NORTH),
        True,
    ),
    (
        "an appended schedule entry",
        shell("printf \"    - cron: '30 5 * * 1'\\n\" >> %s" % NIGHTLY),
        True,
    ),
    # review fc514171.1: an escaped quote before a mid-line hash hides nothing either.
    (
        "an appended schedule entry behind an escaped quote and a hash",
        shell('printf "a\\" # b"; printf "    - cron: \'30 7 * * 1\'\\n" >> %s' % NIGHTLY),
        True,
    ),
    # review 29dddd17.1: a `#` inside a quoted word before the entry is not a comment and hides nothing.
    (
        "an appended schedule entry behind a quoted hash",
        shell("printf '#!x' >/dev/null; printf \"    - cron: '30 6 * * 1'\\n\" >> %s" % NIGHTLY),
        True,
    ),
    (
        "enterprise add with the family row stripped",
        shell("./run.sh enterprise add acme --region north", BARE),
        True,
    ),
    (
        "enterprise add through the module, family row stripped",
        shell("PYTHONPATH=.ci python3 -m rediacc_ci.enterprise.cli add acme", BARE),
        True,
    ),
    # review 7e3a3bcd.1: a row verb that only MENTIONS the path or the cron admits nothing.
    (
        "a heredoc whose row verb names the path only in its purpose",
        shell("cat > workers/west/wrangler.toml <<'EOF' && %s\nname = \"west\"\nEOF" % MENTION_ROW),
        True,
    ),
    (
        "a cron sed whose row verb adds the cron to another config",
        shell("sed -i 's/x/\"0 4 * * *\"/' %s && %s" % (NORTH, OTHER_CRON_ROW)),
        True,
    ),
    (
        "a cron sed whose row verb spells cron= only in its purpose",
        shell("sed -i 's/x/\"0 4 * * *\"/' %s && %s" % (NORTH, MENTION_CRON_ROW)),
        True,
    ),
    # review 516b667f.1: after `--` argparse reads `--ref config=X` as a positional, so no row is recorded.
    (
        "a heredoc whose row verb hides its refs behind `--`",
        shell("cat > workers/west/wrangler.toml <<'EOF' && %s\nname = \"west\"\nEOF" % DASHED_ROW),
        True,
    ),
    # review 05b350db.1: a `#` at the start of a line inside an open quote is text, not a comment.
    ("an appended schedule entry behind a quoted multi-line hash", shell(MULTILINE_QUOTE), True),
    # review 7e3a3bcd.3: a run with no readable inventory does not end the judging of the later runs.
    (
        "enterprise add in a bare directory after one with no inventory",
        shell("cd /tmp && ./run.sh enterprise add a; cd %s && ./run.sh enterprise add b" % BARE),
        True,
    ),
    # review 3e16e7cc.1: a backslash-newline outside quotes still starts a physical line, so the state of the later lines stays aligned.
    (
        "an appended schedule entry after a backslash-newline and a quoted hash",
        shell(BACKSLASH_LINES),
        True,
    ),
    # --- allowed ---
    (
        "the heredoc with its row added in the same command",
        shell("cat > workers/west/wrangler.toml <<'EOF' && %s\nname = \"west\"\nEOF" % ADD_ROW),
        False,
    ),
    (
        "the cron sed with its row added in the same command",
        shell("sed -i 's/x/\"0 4 * * *\"/' %s && %s" % (NORTH, ADD_CRON_ROW)),
        False,
    ),
    (
        "a redirect onto the named config",
        shell("printf 'name = \"acct-n\"\\n' > %s" % NORTH),
        False,
    ),
    (
        "a carried cron rewritten",
        shell('sed -i \'s/"17 \\* \\* \\* \\*"/"17 * * * *"/\' %s' % NORTH),
        False,
    ),
    (
        "a heredoc writing a template config",
        shell("cat > workers/account/x.template.toml <<'EOF'\nname = \"t\"\nEOF"),
        False,
    ),
    (
        "enterprise add with the family row present",
        shell("./run.sh enterprise add acme --region north"),
        False,
    ),
    (
        "enterprise proof add is not enterprise add",
        shell("./run.sh enterprise proof add --region north", BARE),
        False,
    ),
    (
        "a prose sed on a scheduled workflow (finding 8f0fa13c)",
        shell("sed -i 's/^jobs:/# balances them into 6 legs\\njobs:/' %s" % NIGHTLY),
        False,
    ),
    (
        "a heredoc comment spelling a cron entry",
        shell("cat >> %s <<'EOF'\n# - cron: '5 5 * * 5'\nEOF" % NIGHTLY),
        False,
    ),
    (
        "a quoted five-word phrase appended to a config",
        shell("echo '# \"balances them into 6 legs\"' >> %s" % NORTH),
        False,
    ),
    (
        "the carried schedule entry respelled",
        shell("printf \"    - cron: '0 1 * * *'\\n\" >> %s" % NIGHTLY),
        False,
    ),
    ("cat of a config", shell("cat %s" % NORTH), False),
    ("an unrelated redirect", shell("echo x > /tmp/deploy-target-other.txt"), False),
]


def main():
    total = _edit_suite.judge(
        "block_deploy_target_without_row", CASES, _edit_suite.Style(says="BLOCKED", width=60)
    )
    total += _edit_suite.judge(
        "block_deploy_target_without_row_shell",
        SHELL,
        _edit_suite.Style(says="BLOCKED", width=60, rc=True),
    )
    # The function's own contract admits a missing before text (review 3e16e7cc.3).
    try:
        got = guard.missing_crons(
            "config", NORTH, None, BROKEN_TEXT + 'crons = ["0 6 * * *"]\n', set()
        )
    except AttributeError as exc:
        print("*** FAIL *** missing_crons(before=None) raised: %s" % exc)
        total += 1
    else:
        if got != ["0 6 * * *", "17 * * * *"]:
            print("*** FAIL *** missing_crons(before=None) returned %r" % (got,))
            total += 1
    return _edit_suite.finish(total)


if __name__ == "__main__":
    sys.exit(main())
