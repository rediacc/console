"""check:ci-allowlist-key-matching -- an allowlist key must be matched by EQUALITY.

WHY THIS EXISTS. .ci/config/docker-npm-pin-exclusions.json is keyed `<path>:<line>` and was once consumed with `if k in line`. private/account/Dockerfile carries a bare
`npm install` on line 67 and `npm install --omit=dev && \\` on line 91, so the SHORT key
claimed the LONG key's line, the long entry matched nothing, and the dead-entry report
named the correct key as the one to delete. The fix was to match with `==`.

THE INVARIANT THIS GATES is the matcher, not the key shape. A first draft of this gate refused configs where one key is a prefix of another; run against the tree it flagged those two npm-install keys, which are both live, both correct, and harmless under equality. That gate would have made a correct config carry an exemption for a non-problem. Key shapes are the SYMPTOM; `in` is
the DEFECT.

THE RULE. In a script that loads a config under .ci/config/, a key drawn from that config
must not be tested against a line of text with `in` or `.startswith(`. Compare with `==`,
or build the full key and look it up.

Usage: check_allowlist_key_matching.py [--selftest]

---- gate ----
step: Allowlist key matching
needs: none
why: docker-npm-pin-exclusions.json was matched with `k in line`, so the bare
     `npm install` key claimed the `npm install --omit=dev` line and the correct
     entry was reported as dead scaffolding
---- end gate ----
"""

from __future__ import annotations

import ast
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]

# A loop variable holding an allowlist KEY, and a variable holding a line of TEXT.
KEYISH = ("k", "key", "excl", "entry", "pat", "prefix")
TEXTISH = ("line", "raw", "src", "text", "content", "body", "haystack")

# The corpus cannot be allowed to vanish: a walk that lists nothing prints a tick that is indistinguishable from a clean tree. See scripts/gates/check-enumeration-vacuity.ts.
MIN_CONSUMERS = 2


# TypeScript says the same thing with different words: `.includes(` and `.startsWith(` are its substring tests. A TS arm is here because this gate scanned ONLY Python, and that blind spot let a live one survive: scripts/gates/check-unverified-downloads.ts matched its allowlist with `f.url.includes(t)` over bare hosts, so https://awscli.amazonaws.com.attacker.net/x.tgz carried the
# token and was waved through by the gate whose entire job is refusing an unverified download. Fixed 2026-09-04, and a Python-only sweep would not have found it.
TS_TEXTISH = ("line", "raw", "src", "text", "content", "body", "haystack", "url", "ref")
TS_KEYISH = ("k", "key", "t", "tok", "token", "excl", "entry", "pat", "prefix", "allow")

TS_SUBSTRING = re.compile(
    r"\b(?:\w+\.)?(" + "|".join(TS_TEXTISH) + r")\.(includes|startsWith)\(\s*(\w+)\s*\)",
    re.IGNORECASE,
)


def _keyish(arg: str) -> bool:
    """Is `arg` a name that holds an allowlist key? A one-letter stem (`t`, `k`) counts only as the whole name, since a prefix test on it would claim `text` and `target`. A single capital letter (`T`, `C`) is a fixture constant in a test, not a loop variable over entries; a longer capitalised name such as `TOKEN` is read by its stem like any other name."""
    if len(arg) == 1 and arg.isupper():
        return False
    name = arg.lower()
    return name in TS_KEYISH or any(name.startswith(k) for k in TS_KEYISH if len(k) > 1)


def ts_substring_matches(src: str) -> list[str]:
    """`<textish>.includes(<keyish>)` in a file that reads an allowlist.

    Deliberately name-driven, exactly like the Python arm, and stated as a blind spot rather than hidden: `.includes(` is far too common in TypeScript to flag on its own.
    """
    out: list[str] = []
    for i, line in enumerate(src.split("\n"), 1):
        stripped = line.lstrip()
        if stripped.startswith(("//", "*", "/*")):
            continue  # a comment is not code -- the same trap this repo has paid for twice
        for m in TS_SUBSTRING.finditer(line):
            recv, op, arg = m.group(1), m.group(2), m.group(3)
            if _keyish(arg):
                out.append(
                    f"line {i}: `{recv}.{op}({arg})` matches an allowlist entry by substring"
                )
    return sorted(set(out))


def loads_config(src: str) -> bool:
    """Does this script read a file under .ci/config/, or its own allowlist file?"""
    return ".ci/config/" in src or "allowlist" in src.lower()


def _name(node: ast.AST) -> str:
    return node.id.lower() if isinstance(node, ast.Name) else ""


def substring_matches(src: str) -> list[str]:
    """`<keyish> in <textish>` or `<textish>.startswith(<keyish>)` -- both are the defect."""
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return []
    out: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Compare) and len(node.ops) == 1 and isinstance(node.ops[0], ast.In):
            left, right = _name(node.left), _name(node.comparators[0])
            if left.startswith(KEYISH) and right.startswith(TEXTISH):
                out.append(f"line {node.lineno}: `{left} in {right}` matches a key by substring")
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "startswith"
            and node.args
        ):
            obj, arg = _name(node.func.value), _name(node.args[0])
            if obj.startswith(TEXTISH) and arg.startswith(KEYISH):
                out.append(f"line {node.lineno}: `{obj}.startswith({arg})` matches by prefix")
    return sorted(set(out))


def selftest() -> int:
    bad = 0

    def ck(label: str, ok: bool) -> None:
        nonlocal bad
        print(f"  {'ok  ' if ok else 'FAIL'} {label}")
        if not ok:
            bad += 1

    ck(
        "THE REAL DEFECT is found",
        len(substring_matches("for k in excl:\n    if k in line:\n        pass\n")) == 1,
    )
    ck(
        "a prefix test is found too",
        len(substring_matches("for key in excl:\n    if line.startswith(key):\n        pass\n"))
        == 1,
    )
    ck(
        "CONTROL: equality is the fix, and is silent",
        substring_matches("for k in excl:\n    if k == line:\n        pass\n") == [],
    )
    ck(
        "CONTROL: a key in a DICT is a lookup, not a substring test",
        substring_matches("if key in excl:\n    pass\n") == [],
    )
    ck(
        "CONTROL: an unrelated membership test is not flagged",
        substring_matches("if name in seen:\n    pass\n") == [],
    )
    ck("CONTROL: unparseable source yields no verdict", substring_matches("def (:") == [])

    # THE TYPESCRIPT ARM, and the live defect that proved it was needed.
    ck(
        "THE REAL TS DEFECT is found: url.includes(t) over allowlist tokens",
        len(ts_substring_matches("return tokens.some((t) => f.url.includes(t));")) == 1,
    )
    ck(
        "a startsWith prefix test is found too",
        len(ts_substring_matches("if (line.startsWith(key)) return true;")) == 1,
    )
    ck(
        "CONTROL: an anchored host/boundary test is silent",
        ts_substring_matches("return host === t || host.endsWith(`.${t}`);") == [],
    )
    ck(
        "CONTROL: an ordinary .includes on a non-key argument is NOT flagged",
        ts_substring_matches("if (SNAPSHOT_LANGS.includes(lang)) return lang;") == [],
    )
    ck(
        "CONTROL: the same call inside a COMMENT is not code",
        ts_substring_matches("// return tokens.some((t) => f.url.includes(t));") == [],
    )
    ck(
        "CONTROL: a jsdoc line describing it is not code either",
        ts_substring_matches(" * An entry matches when url.includes(token) is true.") == [],
    )
    ck(
        "CONTROL: a one-letter capital constant is not a key (verify-changed.test.ts: line.includes(T))",
        ts_substring_matches("ok = summary.line.includes(T);") == [],
    )
    ck(
        "CONTROL: a name merely starting with a one-letter stem is not a key",
        ts_substring_matches("if (line.includes(target)) return;") == [],
    )
    ck(
        "the key stem still counts as a whole name and as a longer prefix",
        len(ts_substring_matches("ok = line.includes(t) || raw.includes(tokens);")) == 2,
    )
    ck(
        "a capitalised key constant longer than one letter is still flagged",
        len(ts_substring_matches("ok = line.includes(TOKEN);")) == 1,
    )
    return bad


def main(argv: list[str]) -> int:
    print("allowlist key matching: controls first, then the verdict")
    failures = selftest()
    if argv[1:2] == ["--selftest"]:
        print(f"{'✓' if not failures else '✗'} selftest: {failures} failure(s)")
        return 1 if failures else 0
    if failures:
        print(
            "✗ instrument control failed; every verdict below would be meaningless", file=sys.stderr
        )
        return 2

    listed = subprocess.run(
        ["git", "-C", str(ROOT), "ls-files", ".ci/scripts", "scripts"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    consumers = [
        f
        for f in listed
        if f.endswith((".py", ".ts"))
        and loads_config((ROOT / f).read_text(encoding="utf-8", errors="replace"))
    ]

    if len(consumers) < MIN_CONSUMERS:
        print(
            f"✗ VACUOUS: found {len(consumers)} config-reading script(s), floor {MIN_CONSUMERS}. "
            "The walk lost its corpus; refusing a verdict.",
            file=sys.stderr,
        )
        return 1

    findings: list[str] = []
    for f in consumers:
        src = (ROOT / f).read_text(encoding="utf-8", errors="replace")
        hits = ts_substring_matches(src) if f.endswith(".ts") else substring_matches(src)
        findings.extend(f"{f}: {hit}" for hit in hits)

    if findings:
        print(f"✗ {len(findings)} allowlist key(s) matched by substring:", file=sys.stderr)
        for f in findings:
            print(f"    {f}", file=sys.stderr)
        print(
            "\n  A key that is a prefix of another key claims the other one's line. The\n"
            "  longer entry then matches nothing and gets reported as dead scaffolding.\n"
            "  Fix: compare with `==`, or build the full key and look it up in the dict.",
            file=sys.stderr,
        )
        return 1

    print(
        f"✓ allowlist key matching: {len(consumers)} config-reading script(s), all match by equality"
    )
    print("  Blind spot: this reads NAMES, so a key variable called `n` is invisible to it.")
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse("check_allowlist_key_matching.py", sys.argv[1:], switches=("--selftest",))
    sys.exit(main(sys.argv))
