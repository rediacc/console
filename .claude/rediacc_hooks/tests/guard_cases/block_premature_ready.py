"""The test tables of `block_premature_ready`, moved out of the guard so a hook call imports no test data (PLAN-tooling-code-reduction CR5); the guard forwards each name here through `guards.tables`."""

from rediacc_hooks.tests.fixtures.guards.loader import load_table

# `gh` answering is what reaches the enforcement path at all. The suite's own `ready_case` stubs it for exactly this reason, and its comment says why the old "cannot be tested here, it is the network" claim was not a good one: "the command that would have disproved it took one minute to write".
ENVS: list = [
    ("gh-silent-failure", {}, {}),
    # The green world answers the CI read with SUCCESS plus the head sha (one read carries both, so the guard can tell the head did not move) and the head read (operator ruling #c5ade565, the VM receipt at the ready flip) with the real HEAD of `git-main`, a checkout two local commits past `origin/main` that touch no VM side: the push guard's receipt reader judges that range and admits it with no receipt, so the answer is the reader's, not a refusal for an unknown head.
    (
        "ci-green",
        {"CLAUDE_PROJECT_DIR": "{FIXTURE:git-main}"},
        {
            "gh": (
                "#!/bin/sh\n"
                'case " $* " in *" --jq "*) echo "SUCCESS $(git -C "$CLAUDE_PROJECT_DIR" rev-parse HEAD)"; exit 0 ;; esac\n'
                'printf \'{"number": 42, "headRefName": "main", "headRefOid": "%s"}\\n\' '
                '"$(git -C "$CLAUDE_PROJECT_DIR" rev-parse HEAD)"\n'
            )
        },
    ),
    ("ci-red", {}, {"gh": "#!/bin/sh\necho FAILURE\n"}),
]


EDGE_CASES = load_table("block_premature_ready", "EDGE_CASES")
