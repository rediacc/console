"""The test tables of `block_uncapped_heavy_run`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`. The scratch world is a fixed probe directory the static payloads run against: a shell in an uncapped pane scope on a host where a cap can be made. Each EDGE_CASES event names it in its top-level `rediacc_cap_probe` key, the only place the guard reads a probe (51ecdb82.1)."""

import os

from rediacc_hooks import hookio

WORLD = hookio.golden_world("rediacc-guard-uncapped-heavy")

PANE = "user.slice/user-1000.slice/user@1000.service/app.slice/tmux-spawn-1.scope"


def _uncapped_world(_unused):
    os.makedirs(os.path.join(WORLD, "sys-fs-cgroup", PANE), exist_ok=True)
    with open(
        os.path.join(WORLD, "sys-fs-cgroup", PANE, "memory.max"), "w", encoding="utf-8"
    ) as handle:
        handle.write("max\n")
    with open(os.path.join(WORLD, "proc-self-cgroup"), "w", encoding="utf-8") as handle:
        handle.write("0::/%s\n" % PANE)
    with open(os.path.join(WORLD, "available"), "w", encoding="utf-8") as handle:
        handle.write("")
    return WORLD


FIXTURES = {"uncapped": _uncapped_world}

# The variable is read by nothing: naming the fixture here is what builds the world the events below point at.
ENVS: list = [("uncapped pane", {"REDIACC_CAP_WORLD_BUILT": "{FIXTURE:uncapped}"}, {})]


def _event(command):
    return {"tool_input": {"command": command}, "rediacc_cap_probe": WORLD}


EDGE_CASES = [
    [name, _event(command)]
    for name, command in (
        ["npx vitest", "cd packages/cli && npx vitest run src/x.test.ts"],
        [
            "pytest by path",
            ".ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests/test_x.py",
        ],
        ["npm gate script", "npm run check:ci-workflows"],
        ["go test", "cd private/renet && go test ./..."],
        ["npm run ci wraps itself", "npm run ci -- --narrow"],
        ["vm:check is exempt", "npm run vm:check -- --changed"],
        ["the wrapped form", "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npx vitest run"],
        ["git status", "git status --short"],
    )
]
