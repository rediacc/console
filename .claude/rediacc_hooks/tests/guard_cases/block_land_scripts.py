"""The test tables of `block_land_scripts`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`. The scratch world is a fixed directory the static payloads can name: one chain script that calls the batch landing verb under a `.ci/cache/` path, one that only queues, and one outside `.ci/cache/`."""

import os

from rediacc_hooks import hookio

WORLD = hookio.golden_world("rediacc-guard-landscripts")

_CHAIN = "#!/usr/bin/env bash\nREDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch d-1 --all --me d\n"
_QUEUE = "#!/usr/bin/env bash\n./run.sh worktree land --queue d-1 --me d\n"


def _landscripts_world(_unused):
    cache = os.path.join(WORLD, ".ci", "cache", "pause", "d")
    os.makedirs(cache, exist_ok=True)
    for path, text in (
        (os.path.join(cache, "land-next.sh"), _CHAIN),
        (os.path.join(cache, "queue-it.sh"), _QUEUE),
        (os.path.join(WORLD, "land-elsewhere.sh"), _CHAIN),
    ):
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
    return WORLD


FIXTURES = {"landscripts": _landscripts_world}

ENVS: list = [("world", {"REDIACC_LANDSCRIPTS_WORLD": "{FIXTURE:landscripts}"}, {})]

_C = WORLD + "/.ci/cache/pause/d"
EDGE_CASES = [
    ["a chain script run by bash", "bash %s/land-next.sh" % _C],
    [
        "a chain script behind env and nohup",
        "FOO=1 nohup bash %s/land-next.sh > /dev/null 2>&1 &" % _C,
    ],
    ["a cache script that only queues", "bash %s/queue-it.sh" % _C],
    ["reading the chain script", "cat %s/land-next.sh" % _C],
    ["a landing script outside the cache", "bash %s/land-elsewhere.sh" % WORLD],
    ["the queue verb itself", "./run.sh worktree land --queue d-1 --me d"],
]
