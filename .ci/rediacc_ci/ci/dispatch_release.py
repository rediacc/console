#!/usr/bin/env python3
"""Port of the retired `.ci/scripts/ci/dispatch-release.sh` (191 lines), whose answers are frozen in `.ci/rediacc_ci/tests/goldens/twins/ci.dispatch-release.jsonl`.

Decides whether the merged commit that triggered this CI run earns a cd-release-edge release, and dispatches it. The twin's own 67-line header carries the contract (the `bump-none` rule, why the HEAD commit and not the release range, why every
failure path FAILS OPEN, and why the decision and the dispatch are separable);
none of it is restated here.

LIVE CALLERS. This module IS the release decider CI runs; the bash twin is deleted. `--decide-only` runs once, as the child `rediacc_ci.ci.initialize.release_decision` starts in initialize step 6b (056fe87b6), and `.github/workflows/ci.yml`'s `finalize-release-sentinel` runs `python3 -m rediacc_ci.ci.dispatch_release --dispatch-only` after the seal, reading initialize's decision rather than deciding again. `check:ci-release-bump-skip`, `test_gate_dispatch_release.py` and `test_ci_initialize.py` drive this module; `test_ci_dispatch_release.py` holds it to the twin's frozen golden.

Ledger: the ledger (deleted in commit:936280cd35).

-----------------------------------------------------------------------------
DEFECT A, FIXED (2026-10-07): THE TWIN'S `2>&1` MADE gh's STDERR INTO DATA
-----------------------------------------------------------------------------
The twin captures the PR lookup with

    rows=$(gh api ".../pulls" --jq '...' 2>&1 </dev/null)

so any line `gh` writes to stderr WHILE SUCCEEDING becomes a row of the PR table. Each such line is then parsed as `<number> <labels>`, and since it carries no `bump-none` it lands in `keep_prs`. Driven, with a fake `gh` that prints one deprecation notice on stderr and the real table on stdout:

    $ FAKE_GH_STDOUT='570 bump-none' \\
      FAKE_GH_STDERR='Warning: your gh version is out of date' \\
      GITHUB_REPOSITORY=r/c GITHUB_SHA=abcdef1234567890 \\
      bash .ci/scripts/ci/dispatch-release.sh --decide-only
    (warn) #570 carries 'bump-none' but #Warning: does not; releasing
    ::notice title=Release::#570 is labelled bump-none, but #Warning: also
      contains abcdef1 and is not; releasing.
    decision: release

Without the stderr line the same call prints `decision: skip`. So one benign diagnostic on a SUCCEEDING lookup invented a phantom PR, shipped a `bump-none` merge, and named that phantom in a notice a human is expected to believe; a stderr line whose second word is `release` would also have promoted the release to STABLE, past the soak. This port reproduced it until 056fe87b6 made it the decider CI runs, which turned a frozen twin's defect into a live one.

THE FIX: `run_gh_pulls` reads the PR table from gh's STDOUT ONLY (the `--jq` output) when gh exits 0. On that path stderr is a diagnostic: `decide` logs it as ONE warn line (newlines folded, so no line of it can start with `decision:` in the merged text initialize reads), never as a row. On a non-zero exit stderr is the reason, so the fail-open warning still interpolates stderr then stdout, exactly as the twin does. The twin stays frozen; the differential pins this as an INTENTIONAL DELTA (`test_delta_defect_a_*` in `test_ci_dispatch_release.py`, with the twin's release kept as the control), and `check:ci-release-bump-skip` case 1b drives the live module with a warning on stderr.

-----------------------------------------------------------------------------
DEFECT B: THE `keep_prs` TRAILING SPACE IS TRIMMED IN THREE MESSAGES AND NOT
IN THE FOURTH
-----------------------------------------------------------------------------
`${skip_prs% }` and `${keep_prs% }` strip the accumulator's trailing space
everywhere except the final `log_info`, which uses `${keep_prs:-no PR}` and
therefore prints `dispatching cd-release-edge for abcdef1 (#571 )`. Cosmetic, carried verbatim, and pinned by the differential so nobody "tidies" one side only.

-----------------------------------------------------------------------------
DIVERGENCES, BOTH IN TEXT ONLY A HUMAN READS
-----------------------------------------------------------------------------
 1. `gh` NOT ON PATH. The twin has no `require_cmd gh`, so a missing binary
    reaches the lookup as a command-substitution failure and bash's own
    `bash: line 134: gh: command not found` becomes the `${rows}` interpolated
    into the warn line. That message names a bash line number; this port
    interpolates `GH_NOT_FOUND` instead. Same stream, same exit, same
    fail-open branch.
 2. common.sh logs with `echo -e`, which interprets backslash escapes IN THE
    MESSAGE; `rediacc_ci.log` formats the message as data (see `log.py`'s
    "A SECOND DIVERGENCE"). Only reachable when a repository name, sha or gh
    error text contains a backslash.
 3. AN UNWRITABLE $GITHUB_OUTPUT. `>>"$GITHUB_OUTPUT"` fails as a redirection
    and `set -e` turns that into exit 1, with bash naming its own line. This
    port prints `<path>: <strerror>` and returns 1. Same stream, same exit.

UNREADABLE PR IS A REFUSAL (PLAN-gh-retry G3). The lookup goes through `gh_retry.gh`. A 5xx or connection fault that survives the retries exits 1 instead of taking the fail-open release below, because the labels (`bump-none`, `release`) were never read. The `gh workflow run` dispatch stays ONE-SHOT: it is not idempotent.

Exit: 0 whether it dispatched or skipped, 1 on a missing required variable or an unreadable PR, 2 on an unrecognised argument. Anything else is `gh workflow run`'s own status propagated by `set -e`.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys

from rediacc_ci import log
from rediacc_ci.core import gh_retry

# `SKIP_LABEL='bump-none'` (twin :86). The label's meaning lives in
# `.github/labels.yml` and the reviewer's pr-labels vocabulary.
SKIP_LABEL = "bump-none"
# The word in the subject of a commit that goes to `main` directly, with no pull request to carry the label: its checks run and it earns no release (operator ruling ASKED:2026-12-30T08:35Z). `[skip ci]` is no substitute, since it skips the checks too.
NO_RELEASE_TAG = "[no release]"
# GitHub cuts the list of commits in the event of a long push. A list this long may be cut, so it withholds no release.
CUT_COMMITS = 20

# `STABLE_LABEL='release'` (twin :87). Operator ruling 2026-09-30: a merged PR carrying it (and not bump-none) publishes to edge AND stable, skipping the 7-day soak -- the same cd-release-edge run a manual dispatch with `publish_stable: true` starts. Matched exactly like SKIP_LABEL, so `release-notes` and `prerelease` do not count.
STABLE_LABEL = "release"

# The stdout line --decide-only prints when the release goes to stable too, after its `decision: release` line. initialize.py reads it (with GITHUB_OUTPUT cleared for the child, so stdout is the only channel); the PR list follows.
STABLE_LINE = "publish_stable: true"

# The three accepted invocations, and the MODE each selects (twin :91-100).
MODES = {"": "full", "--decide-only": "decide", "--dispatch-only": "dispatch"}

# The two variables the twin refuses without, IN ITS ORDER (twin :102-103). The order is load-bearing: with both unset the twin names GITHUB_REPOSITORY and exits before it ever looks at GITHUB_SHA.
REQUIRED_VARS = ("GITHUB_REPOSITORY", "GITHUB_SHA")

# Divergence 1 above. A stand-in for bash's `line N: gh: command not found`, which cannot be reproduced without naming a line of a file this module is not.
GH_NOT_FOUND = "gh: command not found"

# `--jq '.[] | select(.merged_at != null) | "\\(.number) \\((.labels // []) |
# map(.name) | join(","))"'` (twin :135). Identical to detect-bump-type.sh's, deliberately, and passed to `gh` rather than to a separate `jq` process, so a fake `gh` that ignored `--jq` would exercise a path CI never runs.
PULLS_JQ = (
    '.[] | select(.merged_at != null) | "\\(.number) \\((.labels // []) | map(.name) | join(","))"'
)

# `[[:space:]]` under LC_ALL=C, which is what CI runs (twin :142). Spelled out
# rather than reached through `str.strip()`, whose default set is Python's and includes \x1c-\x1f.
POSIX_SPACE = " \t\n\r\v\f"


def pulls_url(repository: str, sha: str) -> str:
    """`repos/${GITHUB_REPOSITORY}/commits/${GITHUB_SHA}/pulls` (twin :134).

    `commits/{sha}/pulls` and not `pulls?q=`: it follows REBASED commits, which
    this repo needs because it rebase-merges and the PR number is therefore absent from the commit message.
    """
    return "repos/%s/commits/%s/pulls" % (repository, sha)


def short_sha(sha: str) -> str:
    """`${GITHUB_SHA:0:7}`. A bash substring, so a shorter sha is NOT padded."""
    return sha[:7]


def parse_row(row: str) -> tuple[str, str]:
    """One `<number> <label,label,...>` row into its two halves.

    `pr_num="${row%% *}"` is text up to the FIRST space, and
    `labels="${row#"$pr_num"}"; labels="${labels# }"` is the rest with exactly
    ONE leading space removed -- so a row whose label field itself begins with a space keeps the second one, and that is reproduced.
    """
    pr_num = row.split(" ", 1)[0]
    labels = row[len(pr_num) :].removeprefix(" ")
    return pr_num, labels


def has_label(labels: str, wanted: str) -> bool:
    """Exact whole-label membership in a comma-joined label field."""
    return any(label == wanted for label in labels.split(","))


def has_skip_label(labels: str) -> bool:
    """`grep -qx "$SKIP_LABEL" <<<"${labels//,/$'\\n'}"` (twin :153).

    An EXACT whole-line match after commas become newlines, so `no-bump-none` and `bump-none-really` do not count and neither does an empty label field. `bump-none` holds no regex metacharacter, so grep's BRE and this equality agree on every input.
    """
    return has_label(labels, SKIP_LABEL)


def has_stable_label(labels: str) -> bool:
    """`grep -qx "$STABLE_LABEL"` (twin :157), the same exact whole-label match as bump-none."""
    return has_label(labels, STABLE_LABEL)


class UnreadablePullError(Exception):
    """The PR lookup still failed with a 5xx or connection fault after gh_retry's backoff, so the label set is UNKNOWN."""


def run_gh_pulls(repository: str, sha: str) -> tuple[int, str, str]:
    """The lookup, through gh_retry: `(exit status, text, diagnostic)`.

    ON EXIT 0 the text is gh's STDOUT ALONE, the `--jq` rows, and the diagnostic is whatever gh wrote to stderr while succeeding (an upgrade or deprecation notice). Keeping the two apart is the Defect A fix: the twin's `2>&1` parsed that notice as a PR row. ON A NON-ZERO EXIT the text is stderr followed by stdout, the twin's merged capture in the order the differential's fake writes them, because there it is the reason the fail-open warning prints, and the diagnostic is empty.

    A 5xx or connection fault that outlasts the retries raises UnreadablePullError (PLAN-gh-retry G3): an unreadable PR is not an empty label set, and releasing on it could release a `bump-none` PR or withhold a stable label. Any other failure (a 403, a 404) keeps the twin's fail-open meaning.

    Trailing newlines are stripped because `$(...)` strips them, and the all-whitespace test below would otherwise never fire.
    """
    result = gh_retry.gh(["api", pulls_url(repository, sha), "--jq", PULLS_JQ])
    if not result.ok and gh_retry.is_transient(result.stderr):
        raise UnreadablePullError(result.stderr.strip())
    if result.returncode == 127:
        # Divergence 1. bash reaches the same branch with its own wording.
        return 127, GH_NOT_FOUND, ""
    if result.returncode != 0:
        return result.returncode, (result.stderr + result.stdout_raw).rstrip("\n"), ""
    return 0, result.stdout_raw.rstrip("\n"), result.stderr.strip(POSIX_SPACE)


def pushed_subjects() -> list[str]:
    """The subject of every commit of the push that started this run, from the event GitHub hands over; empty when it cannot be read or names none."""
    path = os.environ.get("GITHUB_EVENT_PATH", "")
    try:
        with open(path, encoding="utf-8") as fh:
            commits = json.load(fh)["commits"]
        return [str(commit["message"]).split("\n", 1)[0] for commit in commits]
    except (OSError, ValueError, KeyError, TypeError):
        return []


def is_push_without_release() -> bool:
    """Whether every commit of this push says NO_RELEASE_TAG in its subject. One commit without it, or an event that cannot be read, releases as before."""
    subjects = pushed_subjects()
    return 0 < len(subjects) < CUT_COMMITS and all(
        NO_RELEASE_TAG in subject.lower() for subject in subjects
    )


def decide(repository: str, sha: str) -> tuple[bool, str]:
    """Does this commit earn a release, and does it go to stable too?

    Returns `(release, stable_prs)`: release is the twin's `return 0`, and
    stable_prs names the kept PRs carrying STABLE_LABEL (empty = edge only).
    Stable FAILS CLOSED: every fail-open path returns an empty stable_prs, so
    only a positive label read promotes past the soak.

    Logs its reasoning and emits the same GHA notices in whichever mode it runs. It does NOT touch $GITHUB_OUTPUT; that is `main`'s job.
    """
    status, rows, diagnostic = run_gh_pulls(repository, sha)
    if diagnostic:
        # Defect A's fix: gh's stderr on a SUCCEEDING lookup is reported, never parsed. Folded onto one line so none of it can pose as a `decision:` line in initialize's merged read.
        log.warn(
            "gh api %s succeeded with a diagnostic on stderr (not read as PR rows): %s"
            % (pulls_url(repository, sha), " | ".join(diagnostic.split("\n")))
        )
    if status != 0:
        # Folded like the diagnostic above: gh's stderr is several lines on a failure, and a line of it starting `decision:` must not pose as the decision in initialize's merged read.
        log.warn(
            "could not resolve the PR for %s (%s); dispatching the release anyway"
            % (short_sha(sha), " | ".join(rows.rstrip("\n").split("\n")))
        )
        print(
            "::notice title=Release::PR lookup failed for %s; releasing rather than "
            "risking a silently withheld release." % short_sha(sha)
        )
        return True, ""

    if not rows.strip(POSIX_SPACE):
        if is_push_without_release():
            log.info(
                "release SKIPPED: every commit of this push to main says '%s'" % NO_RELEASE_TAG
            )
            print(
                "::notice title=Release skipped::%s went to main directly with %s, so it earns no "
                "release. It ships with the next release." % (short_sha(sha), NO_RELEASE_TAG)
            )
            return False, ""
        log.info(
            "no merged PR contains %s (direct push, or the API knows of none); dispatching"
            % short_sha(sha)
        )
        return True, ""

    skip_prs = ""
    keep_prs = ""
    stable_prs = ""
    for row in rows.split("\n"):
        if not row:
            continue
        pr_num, labels = parse_row(row)
        if has_skip_label(labels):
            skip_prs += "#%s " % pr_num
        else:
            keep_prs += "#%s " % pr_num
            if has_stable_label(labels):
                stable_prs += "#%s " % pr_num

    if skip_prs and not keep_prs:
        log.info("release SKIPPED: %s carries '%s'" % (skip_prs[:-1], SKIP_LABEL))
        print(
            "::notice title=Release skipped::%s is labelled %s, so %s earns no release: "
            "no tag, no GitHub release, no R2 upload, no edge deploy. Its commits ship "
            "with the next release-worthy merge." % (skip_prs[:-1], SKIP_LABEL, short_sha(sha))
        )
        return False, ""

    if skip_prs:
        log.warn(
            "%s carries '%s' but %s does not; releasing"
            % (skip_prs[:-1], SKIP_LABEL, keep_prs[:-1])
        )
        print(
            "::notice title=Release::%s is labelled %s, but %s also contains %s and is "
            "not; releasing." % (skip_prs[:-1], SKIP_LABEL, keep_prs[:-1], short_sha(sha))
        )

    # Defect B: `${keep_prs:-no PR}` is NOT `${keep_prs% }`, so the trailing
    # space of the accumulator prints inside the parentheses.
    log.info("dispatching cd-release-edge for %s (%s)" % (short_sha(sha), keep_prs or "no PR"))
    if stable_prs:
        log.info(
            "%s carries '%s': publishing to edge AND stable, skipping the 7-day soak"
            % (stable_prs[:-1], STABLE_LABEL)
        )
        print(
            "::notice title=Release to stable::%s is labelled %s, so %s publishes to edge "
            "AND stable, skipping the 7-day soak." % (stable_prs[:-1], STABLE_LABEL, short_sha(sha))
        )
    return True, stable_prs[:-1]


def dispatch(stable: bool) -> int:
    """`gh workflow run cd-release-edge.yml --ref main -f ...` (twin :106-116).

    `stable` appends `-f publish_stable=true`, which drives cd-release-edge's stable
    promote and stable deploys; without it the release is edge only.

    DISPATCH_RELEASE_DRY_RUN is a TEST SEAM and is tested for non-emptiness,
    not truth: `DISPATCH_RELEASE_DRY_RUN=false` still dry-runs, on both sides.

    Returns the exit status the twin would propagate through `set -e`.
    """
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    argv = [
        "gh",
        "workflow",
        "run",
        "cd-release-edge.yml",
        "--ref",
        "main",
        "-f",
        "release_mode=patch",
        "-f",
        "ci_run_id=%s" % run_id,
    ]
    if stable:
        argv += ["-f", "publish_stable=true"]
    if os.environ.get("DISPATCH_RELEASE_DRY_RUN", ""):
        print("DRY-RUN: %s" % " ".join(argv))
        return 0
    try:
        proc = subprocess.run(argv, check=False)
    except FileNotFoundError:
        # `set -e` on a 127 from the shell's own exec failure.
        print(GH_NOT_FOUND, file=sys.stderr, flush=True)
        return 127
    return proc.returncode


def main(argv: list[str]) -> int:
    first = argv[0] if argv else ""
    if first not in MODES:
        log.error(
            "unknown argument '%s' (expected --decide-only, --dispatch-only, or no argument)"
            % first
        )
        return 2
    mode = MODES[first]

    # Read at the call site with a LITERAL name, never through an
    # `env = os.environ` alias and never through a loop variable. The loop
    # variable form is what `check:ci-python-env-registry` has to bank as an OPAQUE entry (`dispatch_release.py:*name`), which is a visible unknown rather than a declared input, and the whole point of that registry is that an environment read is an input a reader can see.
    repository = os.environ.get("GITHUB_REPOSITORY", "")
    sha = os.environ.get("GITHUB_SHA", "")

    # `require_var GITHUB_REPOSITORY` then `require_var GITHUB_SHA`, in the twin's order. Reading both first cannot change the verdict: an environment read has no side effect, and only the FIRST empty one is ever reported.
    for name, value in zip(REQUIRED_VARS, (repository, sha), strict=True):
        if not value:
            log.error("Required environment variable '%s' is not set" % name)
            return 1

    skip_release = False
    stable_prs = ""
    if mode != "dispatch":
        try:
            release, stable_prs = decide(repository, sha)
        except UnreadablePullError as exc:
            log.error(
                "PR lookup for %s still failing after retries (%s); refusing to decide the "
                "release on an unknown label set" % (short_sha(sha), exc)
            )
            return 1
        skip_release = not release

    if mode == "decide":
        key = ""
        if skip_release:
            print("decision: skip")
            key = "skip_release"
        else:
            print("decision: release")
            if stable_prs:
                print("%s (%s)" % (STABLE_LINE, stable_prs))
                key = "publish_stable"
        github_output = os.environ.get("GITHUB_OUTPUT", "")
        if key and github_output:
            try:
                with open(github_output, "a", encoding="utf-8") as fh:
                    fh.write("%s=true\n" % key)
            except OSError as exc:
                # Divergence 3: bash's own redirection error names a line of the twin (`line 202: /no/such: No such file or directory`) and `set -e` turns it into exit 1. Same stream, same exit.
                print("%s: %s" % (github_output, exc.strerror), file=sys.stderr, flush=True)
                return 1
        return 0

    if mode == "dispatch":
        # No lookup, by design: --decide-only already asked, and passed its stable verdict through ci.yml as PUBLISH_STABLE. Exactly "true" and nothing else promotes, so an absent or mangled value stays edge-only.
        stable = os.environ.get("PUBLISH_STABLE", "") == "true"
        print("decision: release")
        if stable:
            print(
                "::notice title=Release to stable::%s publishes to edge AND stable "
                "(publish_stable=true), skipping the 7-day soak." % short_sha(sha)
            )
        sys.stdout.flush()
        return dispatch(stable)

    if skip_release:
        print("decision: skip")
        return 0
    print("decision: release")
    sys.stdout.flush()
    return dispatch(bool(stable_prs))


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
