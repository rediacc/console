"""The OpenBao secret map: its generator (`--write`) and its gate.

    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map            # the gate
    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --selftest # the instrument controls alone
    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write    # regenerate .ci/config/bao-secret-map.json

THE MAP. `.github/actions/bao-secrets` and `rediacc_ci.core.bao_env` name secrets by NAME and read them at a KV v2 path. `.ci/config/bao-secret-map.json` is that translation, GENERATED from the two records the Bitwarden side already keeps: every name of `.ci/config/bws-secret-map.json`, placed by its class in `.ci/config/bws-pr-path.json`:

    pr-safe                         -> ci/pr-safe/<NAME>   (the BAO_PR_TOKEN policy reads only this prefix)
    release-only, ENTERPRISE_ name  -> enterprise/_shared/<NAME>
    release-only, any other name    -> ci/release/<NAME>

Generating rather than hand-keeping it is the point: a second hand-kept table of the same names is a second answer to one question. While both stores exist the Bitwarden records stay the source; when the last workflow has moved, the generator's input moves with them.

WHAT THE GATE ASSERTS
  1. every NAME requested through ./.github/actions/bao-secrets in any workflow or action file is in the map (an unmapped name would otherwise fail only at run time, in whichever job first needs it);
  2. every env name a request produces is a legal shell identifier;
  3. every map path sits under the prefix its name's pr-path class demands, and ends in the name itself;
  4. the map equals what the generator produces now (a name added on the Bitwarden side and not regenerated is red, naming the name and `--write`);
  5. a step that authenticates with `token: ${{ secrets.BAO_PR_TOKEN }}` (the pull-request path, which never gets `id-token: write`) requests only ci/pr-safe/ names, since that token's policy can read nothing else;
  6. the map is not vacuous: at least MIN_MAP_ENTRIES names.

DELIBERATELY NOT ASSERTED: that a path is live in OpenBao. That needs a token, and a gate that needs a token degrades to "passed" wherever the token is absent; liveness is proven at run time, where a missing path fails the step naming it.

NO CALLER FLOOR YET. No workflow uses the composite on the day this lands; the floor arrives with the first family that moves, the way check:ci-bws-map's MIN_CALLERS did.

Control-first: `selftest()` plants each defect in memory and requires a finding for it, and requires the clean fixture to produce none, before any verdict on the tree.
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

from rediacc_ci import workflows
from rediacc_ci.controls import plant
from rediacc_ci.quality import seams

_SEAM = seams.scratch_root("BAO_MAP_ROOT", os.environ.get("BAO_MAP_ROOT"))
ROOT = _SEAM or Path(__file__).resolve().parents[3]
MAP_REL = ".ci/config/bao-secret-map.json"
BWS_MAP_REL = ".ci/config/bws-secret-map.json"
PR_PATH_REL = ".ci/config/bws-pr-path.json"
ACTION_REF = "./.github/actions/bao-secrets"
ADDR = "https://bao.rediacc.io"
FIELD = "value"
MOUNTS = ["ci", "admin", "enterprise"]
PR_PATH_GITHUB_NAME = "BAO_PR_TOKEN"
ENTERPRISE_PREFIX = "ENTERPRISE_"
MIN_MAP_ENTRIES = 30
ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
PREFIX_BY_CLASS = {
    "pr-safe": "ci/pr-safe/",
    "release-only": "ci/release/",
    "enterprise": "enterprise/_shared/",
}

WHY = [
    "Which OpenBao KV v2 path each secret NAME is read from (https://bao.rediacc.io, field `value` of the latest version).",
    ".github/actions/bao-secrets and rediacc_ci.core.bao_env translate NAME -> path through this file, so workflows name secrets, never paths.",
    "GENERATED, never hand-edited: `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write` derives it from .ci/config/bws-secret-map.json (the names) and .ci/config/bws-pr-path.json (each name's class).",
    "pr-safe names live under ci/pr-safe/ (the only prefix the pull-request token BAO_PR_TOKEN reads), ENTERPRISE_ names under enterprise/_shared/, every other name under ci/release/.",
    "The same module run without flags is the gate: every requested name mapped, every path under its class's prefix, this file equal to the generator's output.",
    "`mounts` lists the KV v2 mounts; a path's mount is the longest one that prefixes it.",
]


def _load(rel: str, root: Path | None = None) -> dict:
    path = (root or ROOT) / rel
    with path.open(encoding="utf-8") as fh:
        doc = json.load(fh)
    if not isinstance(doc, dict):
        msg = "%s is not a JSON object" % rel
        raise TypeError(msg)
    return doc


def class_of(name: str, pr_class: str) -> str:
    if pr_class == "pr-safe":
        return "pr-safe"
    if name.startswith(ENTERPRISE_PREFIX):
        return "enterprise"
    return "release-only"


def generate(bws_map: dict, pr_path: dict) -> dict:
    """The map document for these two Bitwarden records. A name pr-path does not class is placed release-only (the class that needs no proof)."""
    names = pr_path.get("names") or {}
    secrets = {}
    for name in sorted(bws_map.get("secrets") or {}):
        pr_class = str((names.get(name) or {}).get("class") or "release-only")
        secrets[name] = PREFIX_BY_CLASS[class_of(name, pr_class)] + name
    return {"$why": WHY, "addr": ADDR, "field": FIELD, "mounts": MOUNTS, "secrets": secrets}


def render(doc: dict) -> str:
    return json.dumps(doc, indent=2) + "\n"


def parse_requests(text: str) -> list[dict]:
    """One dict per `uses: ./.github/actions/bao-secrets` step: `line`, `token` (the `token:` input text), `role`, and `names` [(line, name, env)]. A hand parser over the fixed step shape, like check:ci-bws-map's."""
    lines = text.split("\n")
    steps: list[dict] = []
    for i, line in enumerate(lines):
        m = re.match(r"^(\s*)(-\s+)?uses:\s*" + re.escape(ACTION_REF) + r"\s*(#.*)?$", line)
        if not m:
            continue
        # The step's own keys sit at the indentation of `uses:` (after the dash, if any); walk back to the step's dash and forward to the next sibling.
        key_indent = len(m.group(1)) + len(m.group(2) or "")
        start = i
        if not m.group(2):
            while start > 0 and not re.match(r"^\s*-\s", lines[start]):
                start -= 1
        step = {"line": i + 1, "token": "", "role": "", "names": []}
        j = start + 1 if start != i else i + 1
        while j < len(lines):
            raw = lines[j]
            if raw.strip() and (len(raw) - len(raw.lstrip(" "))) < key_indent:
                break
            tm = re.match(r"^\s*(token|role):\s*(.*?)\s*$", raw)
            if tm:
                step[tm.group(1)] = re.sub(r"\s+#.*$", "", tm.group(2))
            sm = re.match(r"^(\s*)secrets:\s*\|\s*$", raw)
            if sm:
                base = len(sm.group(1))
                k = j + 1
                while k < len(lines):
                    body = lines[k]
                    if body.strip() == "":
                        k += 1
                        continue
                    if len(body) - len(body.lstrip(" ")) <= base:
                        break
                    item = re.sub(r"#.*$", "", body).strip()
                    if item:
                        name, _, env = item.partition(">")
                        step["names"].append((k + 1, name.strip(), (env or name).strip()))
                    k += 1
                j = k
                continue
            j += 1
        steps.append(step)
    return steps


def request_problems(rel: str, text: str, secrets: dict) -> tuple[list[str], int]:
    problems: list[str] = []
    count = 0
    for step in parse_requests(text):
        pr_path = PR_PATH_GITHUB_NAME in step["token"]
        if step["token"] and step["role"]:
            problems.append(
                "%s:%d: a bao-secrets step passes both `role` and `token`" % (rel, step["line"])
            )
        if not step["names"]:
            problems.append("%s:%d: a bao-secrets step requests no secrets" % (rel, step["line"]))
        for line, name, env in step["names"]:
            count += 1
            path = secrets.get(name)
            if not path:
                problems.append(
                    "%s:%d: %s is not in %s (add it to %s, then run --write)"
                    % (rel, line, name, MAP_REL, BWS_MAP_REL)
                )
                continue
            if not ENV_NAME_RE.match(env):
                problems.append("%s:%d: %r is not a legal env name" % (rel, line, env))
            if pr_path and not path.startswith(PREFIX_BY_CLASS["pr-safe"]):
                problems.append(
                    "%s:%d: %s is read with %s, whose policy reads only ci/pr-safe/, but its path is %s"
                    % (rel, line, name, PR_PATH_GITHUB_NAME, path)
                )
    return problems, count


def map_problems(doc: dict, bws_map: dict, pr_path: dict) -> list[str]:
    problems: list[str] = []
    secrets = doc.get("secrets")
    if not isinstance(secrets, dict) or len(secrets) < MIN_MAP_ENTRIES:
        n = len(secrets) if isinstance(secrets, dict) else 0
        return [
            "%s holds %d name(s), fewer than the floor of %d; refusing to pass vacuously"
            % (MAP_REL, n, MIN_MAP_ENTRIES)
        ]
    names = pr_path.get("names") or {}
    for name, path in sorted(secrets.items()):
        pr_class = str((names.get(name) or {}).get("class") or "")
        if not pr_class:
            problems.append("%s: %s has no class in %s" % (MAP_REL, name, PR_PATH_REL))
            continue
        want = PREFIX_BY_CLASS[class_of(name, pr_class)]
        if (
            not isinstance(path, str)
            or not path.startswith(want)
            or path.rsplit("/", 1)[-1] != name
        ):
            problems.append(
                "%s: %s is %s in %s, so its path must be %s%s, not %r"
                % (MAP_REL, name, pr_class, PR_PATH_REL, want, name, path)
            )
    fresh = generate(bws_map, pr_path)
    if doc != fresh:
        stale = sorted(set(fresh["secrets"]) ^ set(secrets))
        changed = sorted(
            n for n in set(fresh["secrets"]) & set(secrets) if fresh["secrets"][n] != secrets[n]
        )
        detail = ", ".join(stale + changed) or "the header"
        problems.append(
            "%s is stale against %s and %s (%s); run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write`"
            % (MAP_REL, BWS_MAP_REL, PR_PATH_REL, detail)
        )
    return problems


SELFTEST_YAML = """\
jobs:
  a:
    steps:
      - uses: ./.github/actions/bao-secrets
        with:
          role: release
          secrets: |
            REL_1 > OUT
            PR_1   # comment
      - run: true
  b:
    steps:
      - name: pr
        uses: ./.github/actions/bao-secrets
        with:
          token: ${{ secrets.BAO_PR_TOKEN }}
          secrets: |
            PR_1
"""


def selftest() -> int:
    bws = {
        "secrets": {
            **{"REL_%d" % i: {} for i in range(MIN_MAP_ENTRIES)},
            "PR_1": {},
            "ENTERPRISE_X": {},
        }
    }
    prp = {
        "names": {
            **{"REL_%d" % i: {"class": "release-only"} for i in range(MIN_MAP_ENTRIES)},
            "PR_1": {"class": "pr-safe"},
            "ENTERPRISE_X": {"class": "release-only"},
        }
    }
    good = generate(bws, prp)
    failures: list[str] = []

    def expect(label: str, problems: list[str], needle: str | None) -> None:
        if needle is None and problems:
            failures.append("%s: the clean fixture produced findings: %s" % (label, problems))
        if needle is not None and not any(needle in p for p in problems):
            failures.append(
                "%s: the planted defect produced no finding naming %r (got %s)"
                % (label, needle, problems)
            )

    steps = parse_requests(SELFTEST_YAML)
    if [s["names"] for s in steps] != [
        [(8, "REL_1", "OUT"), (9, "PR_1", "PR_1")],
        [(18, "PR_1", "PR_1")],
    ]:
        failures.append("parser: read %s from the fixture" % [s["names"] for s in steps])
    if [s["role"] for s in steps] != ["release", ""] or PR_PATH_GITHUB_NAME not in steps[1][
        "token"
    ]:
        failures.append(
            "parser: credential inputs read as %s" % [(s["role"], s["token"]) for s in steps]
        )
    expect("clean requests", request_problems("f.yml", SELFTEST_YAML, good["secrets"])[0], None)
    expect("clean map", map_problems(good, bws, prp), None)
    expect(
        "unmapped",
        request_problems("f.yml", plant(SELFTEST_YAML, "PR_1   #", "NOPE_9   #"), good["secrets"])[
            0
        ],
        "NOPE_9",
    )
    expect(
        "pr token",
        request_problems(
            "f.yml",
            plant(SELFTEST_YAML, "            PR_1\n", "            REL_2\n"),
            good["secrets"],
        )[0],
        "REL_2",
    )
    expect(
        "bad env",
        request_problems("f.yml", plant(SELFTEST_YAML, "> OUT", "> 9BAD"), good["secrets"])[0],
        "9BAD",
    )
    planted = json.loads(json.dumps(good))
    planted["secrets"]["REL_3"] = "ci/pr-safe/REL_3"
    expect("class mismatch", map_problems(planted, bws, prp), "REL_3")
    planted = json.loads(json.dumps(good))
    planted["secrets"]["ENTERPRISE_X"] = "ci/release/ENTERPRISE_X"
    expect("enterprise placement", map_problems(planted, bws, prp), "ENTERPRISE_X")
    grown = json.loads(json.dumps(bws))
    grown["secrets"]["NEW_1"] = {}
    expect(
        "stale",
        map_problems(good, grown, {"names": {**prp["names"], "NEW_1": {"class": "release-only"}}}),
        "NEW_1",
    )
    expect("vacuous", map_problems({"secrets": {}}, bws, prp), "floor")
    for f in failures:
        print("✗ selftest: %s" % f, file=sys.stderr)
    if not failures:
        print(
            "✓ selftest: parser and 7 planted defects behave (each planted defect named, the clean fixture silent)"
        )
    return 1 if failures else 0


def main(argv: list[str]) -> int:
    if "--selftest" in argv:
        return selftest()
    try:
        bws_map = _load(BWS_MAP_REL)
        pr_path = _load(PR_PATH_REL)
    except (OSError, ValueError, TypeError) as exc:
        print("✗ cannot read the Bitwarden records the map derives from: %s" % exc, file=sys.stderr)
        return 1
    if "--write" in argv:
        (ROOT / MAP_REL).write_text(render(generate(bws_map, pr_path)), encoding="utf-8")
        print("wrote %s (%d names)" % (MAP_REL, len(bws_map.get("secrets") or {})))
        return 0
    if selftest() != 0:
        print(
            "✗ instrument control failed; every verdict below would be meaningless", file=sys.stderr
        )
        return 1
    try:
        doc = _load(MAP_REL)
    except (OSError, ValueError, TypeError) as exc:
        print(
            "✗ %s is unreadable (%s); refusing to pass vacuously" % (MAP_REL, exc), file=sys.stderr
        )
        return 1
    problems = map_problems(doc, bws_map, pr_path)
    secrets = doc.get("secrets") if isinstance(doc.get("secrets"), dict) else {}
    requested = 0
    callers = 0
    for path in workflows.call_sites(ROOT):
        text = path.read_text(encoding="utf-8")
        if ACTION_REF not in text:
            continue
        found, n = request_problems(str(path.relative_to(ROOT)), text, secrets)
        problems += found
        requested += n
        callers += 1 if n else 0
    for p in problems:
        print("✗ %s" % p, file=sys.stderr)
    if problems:
        return 1
    print(
        "✓ %s: %d names, each under its class's prefix, equal to the generator's output"
        % (MAP_REL, len(secrets))
    )
    print(
        "✓ %d requested name(s) across %d file(s) calling %s, all mapped"
        % (requested, callers, ACTION_REF)
    )
    print("  Blind spot: this proves NAMES resolve. Liveness in OpenBao is proven at run time.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
