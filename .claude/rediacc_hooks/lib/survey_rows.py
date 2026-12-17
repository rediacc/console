"""The survey-row reading of the writer-brief guard, moved out of `guards/block_writer_brief.py` to bring that guard back under its line budget: a survey table row or `### CL-<id>` section as {files, accept, plan, boxes}, and the path words of an Owns cell (PR-TASK 9f92c43e)."""

import re

PLAN_NAME_RE = re.compile(r"PLAN-[A-Za-z0-9._-]+\.md")
SIG_RE = re.compile(r"`([0-9a-f]{8})`")

# A path-shaped word of a survey's Owns cell: it has a slash, or a dotted file name.
CELL_PATH_RE = re.compile(
    r"[A-Za-z0-9_.@*{}\[\]-]+(?:/[A-Za-z0-9_.@*{}\[\]-]+)+/?|[A-Za-z0-9_@*-][A-Za-z0-9_.@*-]*\.[A-Za-z0-9]+"
)


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def table_row(lines, n):
    """{"files", "accept", "plan", "boxes"} of the table row at `lines[n]`, its columns named by the header above it (`| id | plan | boxes (sig8) | unlock | Owns (files) | accept | model |`)."""
    row = cells(lines[n])
    header = None
    for k in range(n - 1, -1, -1):
        if not lines[k].startswith("|"):
            break
        if re.match(r"^\|[\s:|-]+\|?\s*$", lines[k]) and k > 0:
            header = [h.lower() for h in cells(lines[k - 1])]
            break
    names = {"plan": 1, "boxes": 2, "files": 4, "accept": 5}
    if header:
        for i, name in enumerate(header):
            if "owns" in name or name.startswith("files"):
                names["files"] = i
            elif name.startswith("accept"):
                names["accept"] = i
            elif name.startswith("plan"):
                names["plan"] = i
            elif "box" in name:
                names["boxes"] = i
    return {key: row[i] if i < len(row) else "" for key, i in names.items()}


def section_row(lines, n):
    """The same keys from a `### CL-<id> (PLAN-x.md)` section: its `- Owns:` line, its `accept:` lines, its box sigs."""
    plan = " ".join(PLAN_NAME_RE.findall(lines[n]))
    files, accept, boxes = "", "", []
    for line in lines[n + 1 :]:
        if line.startswith("#"):
            break
        m = re.match(r"^\s*-\s*Owns:\s*(.*)$", line)
        if m:
            files = m.group(1)
        m = re.match(r"^\s*-\s*accept:\s*(.*)$", line, re.IGNORECASE)
        if m and not accept:
            accept = m.group(1)
        if re.match(r"^\s*-\s*box\b", line):
            boxes.extend(SIG_RE.findall(line))
    return {
        "files": files,
        "accept": accept,
        "plan": plan,
        "boxes": " ".join("`%s`" % s for s in boxes),
    }


def cell_globs(cell):
    """The path-shaped words of a survey Owns cell, its parenthesised notes dropped."""
    cell = re.sub(r"\([^)]*\)", " ", cell or "").replace("`", " ")
    return [m.rstrip(".,;:") for m in CELL_PATH_RE.findall(cell) if m.rstrip(".,;:")]
