"""Generated STATE.md regions: `## Delegated` (the `[>]` items of the store) and `## Waiting to land` (the lease tool's unlanded and held leases).

Hand-written copies of these two sections drifted from the store within an hour (bookkeeping rail 3): leases listed as waiting after they had landed, newer ones missing. Both are now rendered from the source of truth. A region reads

    ## Delegated
    <!-- stategen:delegated begin -->
    generated <stamp> sig <sig>
    - #<id> ...
    <!-- stategen:delegated end -->

where `<sig>` is the source's own signature: for `## Delegated` a hash of this session's item ids and states in the store, for `## Waiting to land` a hash of each lease's id, unlanded count, dirty count and open hold as the lease tool reported them. A hand-typed body under either heading is replaced, never merged. The regions sit outside the hand budget (`AGENT_STATE_MAX_CHARS`): they are applied after the hand body was judged, and each is capped in lines.

A generator that raises leaves a `STATE GENERATOR FAILED ... stale as of <stamp>` line in the region and no old text. Read time (`agent_state_briefing`) renders live; the file is rewritten only by `refresh_state_file`, called by the PreCompact hook.
"""

import contextlib
import hashlib
import json
import os
import re
import stat
import subprocess
import tempfile
import time

import wl_core as C

MAX_LINES = 25
MAX_TEXT = 110


def _stamp(now=None):
    return time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime(now if now is not None else time.time()))


def _short(text):
    t = " ".join(str(text or "").split())
    return t if len(t) <= MAX_TEXT else t[: MAX_TEXT - 3] + "..."


def _cap(lines):
    if len(lines) <= MAX_LINES:
        return lines
    return [*lines[:MAX_LINES], "- (+%d more, see the store)" % (len(lines) - MAX_LINES)]


def delegated_items(items, session_id):
    return sorted(
        (
            r
            for r in items or []
            if r.get("state") == ">" and C.owned_by_me(r.get("owner"), session_id)
        ),
        key=lambda r: str(r["id"]),
    )


def render_delegated(items, session_id):
    """One line per `[>]` item this session owns: id, worker, text."""
    rows = delegated_items(items, session_id)
    lines = [
        "- #%s worker:%s %s"
        % (r["id"], r.get("worker") or "none", _short(r.get("basetext") or r.get("text")))
        for r in rows
    ]
    return _cap(lines) or ["(none)"]


MAX_BOXES = 4


def _count_unlanded(value):
    """Unlanded commits of one `leases --json` row: `{repo: [sha]}` there, a bare count per repo or in total from older callers. Any other per-repo value, a null included (the lease tool lists a repo only with a non-empty commit list, so a per-repo null is a broken row), raises; a missing or null field at the top counts as 0, so the section shows a generator failure rather than a lease counted as 0 and hidden (review 13e1000b.1)."""
    if not isinstance(value, dict):
        return int(value or 0)
    total = 0
    for repo, shas in value.items():
        if isinstance(shas, list):
            total += len(shas)
        elif isinstance(shas, int) and not isinstance(shas, bool):
            total += shas
        else:
            raise TypeError("unlanded[%r] is %s, not a list of shas" % (repo, type(shas).__name__))
    return total


def _box_ref(box):
    """`PLAN-x.md#sig8` for a box row of the lease record (a dict), or the value as given."""
    if isinstance(box, dict):
        return "%s#%s" % (box.get("plan") or "?", box.get("sig") or "?")
    return str(box)


def render_waiting(leases):
    """One line per lease with unlanded commits, an open hold or dirty paths."""
    lines = []
    for lz in sorted(leases or [], key=lambda x: str(x.get("id"))):
        hold = lz.get("hold") or {}
        held = bool(hold.get("open"))
        unlanded = _count_unlanded(lz.get("unlanded"))
        dirty = int(lz.get("dirty") or 0)
        if not (unlanded or held or dirty):
            continue
        row = "- %s unlanded:%d dirty:%d" % (lz.get("id"), unlanded, dirty)
        boxes = lz.get("boxes") or []
        if boxes:
            refs = [_box_ref(b) for b in boxes]
            row += " boxes:%s" % ",".join(refs[:MAX_BOXES])
            if len(refs) > MAX_BOXES:
                row += " (+%d more)" % (len(refs) - MAX_BOXES)
        if held:
            row += " HELD(%s)" % _short(hold.get("reason") or hold.get("item") or "")
        lines.append(row)
    return _cap(lines) or ["(none)"]


CACHE_TTL = 300
FETCH_TIMEOUT = 90


def _cache_path(root):
    """The lease cache, under the root's own ignored `.ci/cache/`: a predictable name in the shared temp directory let another local user plant the lease data STATE.md renders (review 6a0e8f44.4)."""
    return os.path.join(str(root), ".ci", "cache", "stategen-leases.json")


def _read_cache(cache, ttl):
    """The cached record (`{"leases": [...]}` or `{"error": "..."}`) when it is a regular file this user owns, younger than `ttl`, opened without following a symlink; else None."""
    try:
        fd = os.open(cache, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    except OSError:
        return None
    with os.fdopen(fd, encoding="utf-8") as f:
        st = os.fstat(f.fileno())
        if not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid():
            return None
        if time.time() - st.st_mtime >= ttl:
            return None
        try:
            data = json.load(f)
        except ValueError:
            return None
    return data if isinstance(data, dict) else None


def _write_cache(cache, record):
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(cache), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(record, f)
    os.replace(tmp, cache)


def fetch_leases(root, ttl=CACHE_TTL):
    """The lease tool's JSON, cached for `ttl` seconds (the listing takes tens of seconds on a loaded host and the Stop check reads the briefing every turn); raises on a non-zero exit, a timeout or unparsable output. A failure is cached for the same window, so a broken or hung tool costs one run per window rather than one per read (review 6a0e8f44.2)."""
    cache = _cache_path(root)
    cached = _read_cache(cache, ttl)
    if cached is not None:
        if isinstance(cached.get("leases"), list):
            return cached["leases"]
        if cached.get("error"):
            raise RuntimeError("cached lease tool failure: %s" % cached["error"])
    try:
        p = subprocess.run(
            [os.path.join(str(root), "run.sh"), "worktree", "leases", "--json"],
            cwd=str(root),
            capture_output=True,
            text=True,
            timeout=FETCH_TIMEOUT,
            check=True,
            stdin=subprocess.DEVNULL,
        )
        data = json.loads(p.stdout)
        if not isinstance(data, list):
            raise TypeError("leases --json is not a list")
    except Exception as exc:
        with contextlib.suppress(OSError):
            _write_cache(cache, {"error": "%s: %s" % (type(exc).__name__, _short(exc))})
        raise
    # A cache that cannot be written (read-only tree) costs the cache, not the listing that succeeded.
    with contextlib.suppress(OSError):
        _write_cache(cache, {"leases": data})
    return data


def _store_sig(items, session_id):
    mine = sorted(
        "%s:%s" % (r["id"], r["state"])
        for r in items or []
        if C.owned_by_me(r.get("owner"), session_id)
    )
    return hashlib.sha1("|".join(mine).encode("utf-8", "replace")).hexdigest()[:16]


def region_text(key, lines, stamp, sig):
    return "<!-- stategen:%s begin -->\ngenerated %s sig %s\n%s\n<!-- stategen:%s end -->" % (
        key,
        stamp,
        sig,
        "\n".join(lines),
        key,
    )


def failed_text(key, exc, stale_stamp):
    return (
        "<!-- stategen:%s begin -->\nSTATE GENERATOR FAILED (%s: %s); stale as of %s\n"
        "<!-- stategen:%s end -->"
    ) % (key, type(exc).__name__, _short(exc), stale_stamp, key)


def _replace_section(body, heading, region):
    """Replace the body under `heading` (to the next `## ` line) with `region`, or append the section when absent."""
    pat = re.compile(r"^%s[^\n]*\n.*?(?=^## |\Z)" % re.escape(heading), re.MULTILINE | re.DOTALL)
    block = "%s\n%s\n\n" % (heading, region)
    if pat.search(body):
        return pat.sub(lambda _m: block, body, count=1)
    return body.rstrip() + "\n\n" + block


def apply_regions(body, items, leases, session_id, now=None, stale_stamp=None, lease_error=None):
    """The body with both generated regions in place. A failed lease read, or a render that raises, becomes the FAILED line for that region only."""
    stamp = _stamp(now)
    stale = stale_stamp or stamp
    try:
        dreg = region_text(
            "delegated", render_delegated(items, session_id), stamp, _store_sig(items, session_id)
        )
    except Exception as exc:
        dreg = failed_text("delegated", exc, stale)
    try:
        if lease_error is not None:
            raise lease_error
        if leases is None:
            raise RuntimeError("no lease data")
        wsig = hashlib.sha1(
            json.dumps(
                [
                    [
                        lz.get("id"),
                        lz.get("unlanded"),
                        lz.get("dirty"),
                        bool((lz.get("hold") or {}).get("open")),
                    ]
                    for lz in leases
                ]
            ).encode()
        ).hexdigest()[:16]
        wreg = region_text("waiting", render_waiting(leases), stamp, wsig)
    except Exception as exc:
        wreg = failed_text("waiting", exc, stale)
    out = _replace_section(body or "", "## Delegated", dreg)
    return _replace_section(out, "## Waiting to land", wreg)


def _fail_both(body, exc, stale_stamp):
    stale = stale_stamp or _stamp()
    out = _replace_section(body or "", "## Delegated", failed_text("delegated", exc, stale))
    return _replace_section(out, "## Waiting to land", failed_text("waiting", exc, stale))


def render_for_briefing(root, session_id, body, stale_stamp=None):
    """Read-time rendering: loads the store and the leases itself; any failure becomes the FAILED line."""
    lease_error = None
    leases = None
    try:
        leases = fetch_leases(root)
    except Exception as exc:
        lease_error = exc
    try:
        import wl_store as S

        items = S.load(C.worklist_for(root), sync=False).items
    except Exception as exc:
        return _fail_both(body, exc, stale_stamp)
    return apply_regions(
        body, items, leases, session_id, stale_stamp=stale_stamp, lease_error=lease_error
    )


def refresh_state_file(root, session_id):
    """Rewrite the generated regions inside this session's own section of STATE.md (PreCompact caller). True when the file changed. Other sections stay byte-identical; a file with no section of this session is left alone."""
    import wl_store as S

    path = S.agent_state_path(root, session_id)
    text = path.read_text(encoding="utf-8")
    sections = S.agent_state_parse(text, path.stat().st_mtime)
    mine = S.agent_state_mine(sections, session_id)
    if mine is None:
        return False
    mine["body"] = render_for_briefing(
        root, session_id, mine["body"], stale_stamp=S.agent_state_stamp(mine["ts"])
    )
    merged = S.agent_state_render(sections)
    if merged == text:
        return False
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(merged)
    os.replace(tmp, path)
    return True
