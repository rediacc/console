"""`rediacc_ci.quality.workflows` against the greps and awk programs it replaces.

WHY A DIFFERENTIAL. Four of the five banned patterns are handed to `grep -n` as BASIC regular expressions, and one of them -- `script:[[:space:]]*|` -- depends on `|` being LITERAL in BRE. Read as ERE it would match every line. Two of the structural rules are awk state machines whose indentation arithmetic is 1-based and spaces-only. Running the real tools and comparing is the only
form of this test that can fail for the right reason.

The whole gate is covered by the ledger (deleted in commit:936280cd35) over five distinct trees.
"""

import pathlib
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import workflows as mod
from rediacc_ci.quality.guard_mutants import read_declarations, scan
from rediacc_ci.tests import differential as diff

BANNED_GREPS = [
    ("continue-on-error", 0),
    ("script:[[:space:]]*|", 1),
    ("pull_request_target", 2),
    ("secrets:[[:space:]]*inherit", 3),
    ("allow-unsafe-pr-checkout", 4),
]

LINES = [
    "    continue-on-error: true",
    "        script: |",
    "        script: return await require('./x.cjs')()",
    "  pull_request_target:",
    "    secrets: inherit",
    "    secrets:   inherit",
    "      allow-unsafe-pr-checkout: true",
    "      - uses: actions/checkout@v4",
    "# continue-on-error: true",
    "",
]


@pytest.mark.parametrize(("pattern", "index"), BANNED_GREPS)
@pytest.mark.parametrize("line", LINES)
def test_banned_patterns_match_basic_grep(
    tmp_path: pathlib.Path, pattern: str, index: int, line: str
) -> None:
    """The port's regex and the twin's BRE agree, line for line."""
    target = tmp_path / "w.yml"
    target.write_text(line + "\n", encoding="utf-8")
    code, _out, _err = diff.bash_streams("grep -n %s w.yml" % _shq(pattern), cwd=str(tmp_path))
    assert bool(mod.BANNED[index][0].search(line)) is (code == 0)


def _shq(value: str) -> str:
    return "'" + value.replace("'", "'\"'\"'") + "'"


# The block-scalar parser. Each fixture names the property it is here for.
BLOCK_FIXTURES = [
    "    steps:\n      - name: Thin\n        run: |\n          ./x.sh\n      - name: next\n",
    "      - name: X\n        run: |\n          # a comment\n          echo hi\n",
    "      - name: X\n        run: |\n          echo a\n\n          echo b\n",
    "      - name: X\n        run: |\n          echo a\n      - name: Y\n        run: echo b\n",
    "        run: echo hi\n",  # not a block scalar
    "        run: >\n          folded\n",  # the folded form counts too
    "jobs:\n  x:\n",  # nothing at all
    "        run: |\n          echo a\n",  # unnamed
]


@pytest.mark.parametrize("content", BLOCK_FIXTURES)
def test_block_parser_matches_the_twins_awk(tmp_path: pathlib.Path, content: str) -> None:
    target = tmp_path / "w.yml"
    target.write_text(content, encoding="utf-8")
    prog = tmp_path / "prog.awk"
    prog.write_text(_TWIN_AWK, encoding="utf-8")
    code, out, err = diff.bash_streams("awk -f prog.awk w.yml", cwd=str(tmp_path))
    assert code == 0, err
    expected = []
    for line in out.split("\n"):
        if line == "":
            continue
        start, count, name = line.split("\t", 2)
        expected.append((int(start), int(count), name))
    got = [(b.start, b.count, b.step) for b in mod.parse_run_blocks(mod.read_lines(target))]
    assert got == expected


# Lifted from `.ci/scripts/quality/check-workflows.sh`'s heredoc, unchanged.
_TWIN_AWK = r"""
function record() {
    if (inblock) {
        printf "%d\t%d\t%s\n", startline, count, sname
        inblock = 0
    }
}
{
    line = $0
    sub(/\r$/, "", line)
    if (line ~ /^[[:space:]]*$/) { next }
    match(line, /^ */)
    cur = RLENGTH
    if (inblock) {
        if (cur > keyindent) {
            rest = substr(line, cur + 1)
            if (substr(rest, 1, 1) != "#") count++
            next
        } else {
            record()
        }
    }
    if (line ~ /^[[:space:]]*(-[[:space:]]+)?name:[[:space:]]/) {
        nm = line
        sub(/^[[:space:]]*(-[[:space:]]+)?name:[[:space:]]*/, "", nm)
        sub(/[[:space:]]+$/, "", nm)
        stepname = nm
    }
    if (line ~ /^[[:space:]]*run:[[:space:]]*[|>]/) {
        keyindent = cur
        inblock = 1
        count = 0
        startline = NR
        sname = stepname
    }
}
END { record() }
"""

ENV_FIXTURES = [
    "    env:\n      SSH_KEY: $RUNNER_TEMP/renet/.ssh/id_rsa\n",  # run 29830623794
    "    env:\n      SECRET_X: $SOME_VAR\n",  # widened 2026-09-02
    "    env:\n      T: ${{ runner.temp }}\n",  # the correct form
    "    env:\n      # documents ${IN_FLIGHT_VERSION:-}\n",  # ops-housekeeping.yml:72
    "    env:\n      A: 1\n    run: echo $HOME\n",  # dedented out of the mapping
    "    run: echo $HOME\n",  # no env: block
    "    env:\n\n      A: $B\n",  # a blank line inside the mapping
]


@pytest.mark.parametrize("content", ENV_FIXTURES)
def test_env_rule_matches_the_twins_awk(tmp_path: pathlib.Path, content: str) -> None:
    target = tmp_path / "w.yml"
    target.write_text(content, encoding="utf-8")
    prog = tmp_path / "env.awk"
    prog.write_text(_TWIN_ENV_AWK, encoding="utf-8")
    code, out, err = diff.bash_streams("awk -f env.awk w.yml", cwd=str(tmp_path))
    assert code == 0, err
    expected = [line for line in out.split("\n") if line != ""]
    got = ["%d:%s" % (number, line) for number, line in mod.env_shell_hits(mod.read_lines(target))]
    assert got == expected


_TWIN_ENV_AWK = r"""
/^[[:space:]]*env:[[:space:]]*$/ { inenv=1; envind=match($0, /[^ ]/); next }
inenv {
    ind = match($0, /[^ ]/)
    if ($0 ~ /^[[:space:]]*$/) next
    if (ind <= envind) { inenv=0 }
    else if ($0 ~ /^[[:space:]]*#/) next
    else if ($0 ~ /\$\{?[A-Za-z_][A-Za-z0-9_]*/ &&
             $0 !~ /\$\{\{/) { print NR ":" $0 }
}
"""

SLURP_FIXTURES = [
    'gh api x --paginate --slurp \\\n    --jq ".[]"\n',  # run 31321043543
    'gh api x --slurp --jq ".[]"\n',
    "gh api x --slurp\n",
    'gh api x --jq ".[]"\n',
    "# never combine --slurp with --jq\n",
    'gh api x --slurp \\\n# a comment resets the join\n--jq ".[]"\n',
]


@pytest.mark.parametrize("content", SLURP_FIXTURES)
def test_slurp_jq_matches_the_twins_awk(tmp_path: pathlib.Path, content: str) -> None:
    target = tmp_path / "s.sh"
    target.write_text(content, encoding="utf-8")
    prog = tmp_path / "slurp.awk"
    prog.write_text(_TWIN_SLURP_AWK, encoding="utf-8")
    code, out, err = diff.bash_streams("awk -f slurp.awk <s.sh", cwd=str(tmp_path))
    assert code == 0, err
    expected = [int(line) for line in out.split("\n") if line != ""]
    assert mod.slurp_jq_offenders(content) == expected


_TWIN_SLURP_AWK = r"""
/^[[:space:]]*#/ { joined = ""; next }
{ line = $0; n[++c] = NR
  if (joined != "") { joined = joined " " line } else { joined = line; start = NR }
  if (line ~ /\\[[:space:]]*$/) next
  if (joined ~ /--slurp/ && joined ~ /--jq/) print start
  joined = "" }
"""


def test_the_uses_anchor_blind_spot_is_pinned() -> None:
    """`^\\s+uses:\\s` misses the `- uses:` YAML list form.

    That is the twin's behaviour: `uses:` must follow WHITESPACE, so a step with no `name:` has its pin unchecked. Widening the pattern would be a verdict change on any tree carrying that spelling, so the port keeps it and this assertion is the record.
    """
    assert mod.USES_RE.search("        uses: actions/checkout@v4")
    assert not mod.USES_RE.search("      - uses: actions/checkout@v4")


# --- the .py widening, 2026-09-08 ------------------------------------------- `check_gh_slurp_jq` walked `.ci/scripts` taking only `.sh`, so once W7 ported the quality gates to Python the scan stopped reading 72 files that mention `gh` -- and it reported nothing about it, because a matcher that stops matching finds no offenders and exits 0. The glob now takes both, and
# `slurp_jq_offenders` had to learn Python's continuation, which is a running BRACKET DEPTH rather than a trailing backslash.

_PY_OFFENDER = (
    "import subprocess\n"
    "subprocess.run(\n"
    "    [\n"
    '        "gh", "api", "repos/x/issues",\n'
    '        "--paginate", "--slurp",\n'
    '        "--jq", ".[]",\n'
    "    ],\n"
    ")\n"
)


def test_a_wrapped_python_gh_call_is_seen():
    """THE REGRESSION. A per-line `ends with an open bracket` test was written first and this refused it: the `"gh", "api", ...` line opens nothing, so a suffix test ends the join two lines before `--slurp` and `--jq` ever meet."""
    assert mod.slurp_jq_offenders(_PY_OFFENDER) == [2]


def test_the_bash_form_still_fires():
    """The corpus this was written against must not move. Depth and backslash are independent tests, ORed, so bash sees exactly what it saw before."""
    assert mod.slurp_jq_offenders(
        'gh api repos/x/issues --paginate --slurp \\\n    --jq ".[]"\n'
    ) == [1]


def test_a_wrapped_python_call_without_slurp_is_not_a_finding():
    """THE ANTI-SILENCER HALF, and the one that makes joining safe to widen: joining more lines together must not start inventing pairs. The same five-line call with no `--slurp` is clean."""
    clean = _PY_OFFENDER.replace('"--paginate", "--slurp",', '"--paginate",')
    assert mod.slurp_jq_offenders(clean) == []


def test_a_comment_still_resets_the_join():
    """Unchanged behaviour, asserted because the depth counter is reset in the same arm and a reset that forgot one of the two would leak a bracket across a comment."""
    assert mod.slurp_jq_offenders('gh api x --slurp \\\n# a comment\n    --jq ".[]"\n') == []


def test_a_workflow_and_an_action_sharing_a_short_label_are_judged_apart(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A fat `ci.yml` workflow must not be hidden by a thin `.github/actions/ci.yml` read after it: both have the short label `ci.yml`."""
    monkeypatch.delenv(mod.ACTIONS_DIR_ENV, raising=False)
    fat = "".join("          echo %d\n" % i for i in range(30))
    wf = tmp_path / ".github" / "workflows"
    act = tmp_path / mod.DEFAULT_ACTIONS_DIR
    wf.mkdir(parents=True)
    act.mkdir(parents=True)
    (wf / "ci.yml").write_text(
        "jobs:\n  a:\n    steps:\n      - name: fat\n        run: |\n" + fat, encoding="utf-8"
    )
    (act / "ci.yml").write_text(
        "runs:\n  steps:\n    - shell: bash\n      run: echo hi\n", encoding="utf-8"
    )
    errors = mod.Errors()
    mod.check_inline_run_blocks(errors, tmp_path, ".github/workflows", 8)
    assert errors.count == 1


# --- guard_mutants.read_declarations (review findings 224eea76.1 and 224eea76.3) ---


def test_an_annotated_defect_is_read():
    out = read_declarations('DEFECT: tuple[str, str] = ("aaa", "bbb")\nx = "aaa"\n')
    assert out["errors"] == []
    assert [p["label"] for p in out["plants"]] == ["DEFECT"]
    assert out["plants"][0]["spans"]


def test_a_plain_defect_is_still_read():
    out = read_declarations('DEFECT = ("aaa", "bbb")\n')
    assert out["errors"] == []
    assert [p["label"] for p in out["plants"]] == ["DEFECT"]


def test_a_second_declaration_is_an_error():
    out = read_declarations('DEFECT = ("aaa", "bbb")\nDEFECT = ("ccc", "ddd")\n')
    assert any("declared twice" in e for e in out["errors"])


def test_scan_lists_a_guard_that_annotates_its_declaration(tmp_path):
    """Review 40bf6c74.1: the file prefilter no longer drops `DEFECT: T = ...`."""
    (tmp_path / "g.py").write_text('DEFECT: tuple[str, str] = ("aaa", "bbb")\nx = "aaa"\n')
    (tmp_path / "plain.py").write_text("x = 1\n")
    rows = scan(str(tmp_path))
    assert [r["stem"] for r in rows] == ["g"]
    assert rows[0]["plants"][0]["spans"]


def test_scan_spans_index_the_raw_bytes_of_a_crlf_guard(tmp_path):
    """Review 40bf6c74.2: with CRLF line endings the spans still point at `old` in the file's own bytes."""
    raw = b'DEFECT = ("needle", "other")\r\nline = 1\r\nuse = "needle"\r\n'
    (tmp_path / "g.py").write_bytes(raw)
    spans = scan(str(tmp_path))[0]["plants"][0]["spans"]
    assert spans
    for start, end in spans:
        assert raw[start:end] == b"needle"


# Review 09a8adf6.2: the `Gate paths are honest` step carries the GitHub token its build:www needs. build:www fetches the latest release from the GitHub API and throws when an unauthenticated runner hits the shared 60/hour cap; the manifest entry of check:ci-gate-paths-honest declares the same `GITHUB_TOKEN` env, and the step is hand-written, so nothing else holds the two together.
GATE_PATHS_STEP = "Gate paths are honest"


def _step_block(text: str) -> str:
    start = text.index("      - name: %s\n" % GATE_PATHS_STEP)
    nxt = re.search(r"^      - (?:name|id|uses):", text[start + 10 :], re.MULTILINE)
    return text[start : start + 10 + nxt.start()] if nxt else text[start:]


def test_the_hand_written_step_carries_the_github_token_the_manifest_declares() -> None:
    workflow = pathlib.Path(paths.from_root(".github", "workflows", "ci-quality.yml"))
    block = _step_block(workflow.read_text(encoding="utf-8"))
    assert "npm run build:www" in block
    assert "GITHUB_TOKEN: ${{ github.token }}" in block
    manifest = paths.from_root("scripts", "ci-runner", "manifest.ts").read_text(encoding="utf-8")
    entry = manifest[manifest.index("id: 'check:ci-gate-paths-honest'") :][:6000]
    assert "GITHUB_TOKEN: '${{ github.token }}'" in entry


# Run 52009317304 (2026-12-26): five gates were red under the trace because the tracing job lacked what their own lane installs, so a linter was downloaded mid-trace, mypy was absent and the worker suites had no dependencies.
TRACE_TOOLS_USE = "uses: ./.github/actions/trace-tools"
TRACE_CALL = re.compile(
    r"^\s+npx tsx scripts/ci-runner/trace-honest(?:-lane)?\.ts --(?!selftest)", re.MULTILINE
)


def _tracing_jobs_without_tools(text: str) -> tuple[int, list[str]]:
    """(how many jobs trace gates, those of them with no trace-tools step before the trace)."""
    blocks = re.split(r"^  (?=[A-Za-z0-9_-]+:$)", text, flags=re.MULTILINE)
    tracing = [(b, m.start()) for b in blocks if (m := TRACE_CALL.search(b))]
    lacking = [b.split(":", 1)[0] for b, at in tracing if TRACE_TOOLS_USE not in b[:at]]
    return len(tracing), lacking


def test_no_job_of_ci_yml_traces_gates() -> None:
    """The rotation is gone (ASKED:2026-12-31T04:33Z). A job that traces there again joins the list of the test below."""
    text = pathlib.Path(paths.from_root(".github", "workflows", "ci.yml")).read_text("utf-8")
    assert _tracing_jobs_without_tools(text) == (0, [])


@pytest.mark.parametrize("name", ["ci-quality.yml"])
def test_every_job_that_traces_gates_installs_their_tools_first(name: str) -> None:
    text = pathlib.Path(paths.from_root(".github", "workflows", name)).read_text(encoding="utf-8")
    assert _tracing_jobs_without_tools(text) == (1, [])
    count, lacking = _tracing_jobs_without_tools(text.replace(TRACE_TOOLS_USE, "run: true"))
    assert (count, len(lacking)) == (1, 1), "CONTROL: a job without the step is found"


def test_the_trace_tools_cover_the_five_gates_that_lacked_one() -> None:
    action = pathlib.Path(paths.from_root(".github", "actions", "trace-tools", "action.yml"))
    text = action.read_text(encoding="utf-8")
    needed = ["acquire shellcheck", "acquire shfmt", "ensure_actionlint", '"mypy==${MYPY_VERSION}"']
    needed += ["npm ci --prefix workers/%s" % w for w in ("www", "proxy", "ops-health", "mcp")]
    assert [n for n in needed if n not in text] == []


def test_the_control_a_step_without_the_env_is_detected() -> None:
    stripped = _step_block(
        "      - name: %s\n        run: |\n          npm run build:www\n      - name: next\n"
        % GATE_PATHS_STEP
    )
    assert "GITHUB_TOKEN: ${{ github.token }}" not in stripped


@pytest.mark.parametrize(
    "line",
    [
        'echo "x=$(cmd)" >> "$GITHUB_OUTPUT"; echo "::error::done"',
        'echo "PR #$(cmd)"',
        'echo "x=$(cmd)"',
    ],
)
def test_an_echoed_substitution_is_flagged_even_beside_an_error_annotation_or_a_hash(line):
    assert [n for n, _ in mod.echo_substitution_hits([line])] == [1]


@pytest.mark.parametrize(
    "line",
    [
        'echo "::error::$(cmd)"',
        'echo "now $(date +%s)"',
        '# echo "x=$(cmd)"',
        'v="$(cmd)"',
    ],
)
def test_an_annotation_a_date_a_comment_or_a_plain_assignment_stays_silent(line):
    assert mod.echo_substitution_hits([line]) == []
