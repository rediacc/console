# Side session "{{NAME}}": how this repo works, and what is different here

<!-- Template for `./run.sh side start` (.ci/rediacc_ci/dev/side_session.py). Each {{SLOT}} is filled in; the per-area blocks come from .ci/config/side-areas.json. The rendered file lands in the lease's git dir, never in the tree. -->

## The normal flow (for context)

- The main checkout (`{{MAIN_CHECKOUT}}`, branch `{{BRANCH}}`) is run by the main session, named `{{MAIN_SESSION}}`. It lands work, reviews it, deploys to bench, and runs many writers.
- Every writer works in its own lease: a separate detached checkout under `.claude/worktrees/<id>`. Commits made in a lease reach the branch only when the main session lands them.
- Land means a checked cherry-pick onto the branch, after the final check (`scripts/ci-runner/verify-changed.ts`) and a per-commit review pass.
- CLAUDE.md in this folder holds the full house rules. Read its Session Defaults and Terminology sections once.

## What is different for this session

- This is the session's lease: `{{LEASE_PATH}}`. Work only inside it.
- The session's area is {{AREAS}}. The main session holds its own writers off this area while the side session works, so no one else races it there.
- The guards run here as everywhere: a refused command is answered or reported to the main session, never reached by another spelling. The Stop hook is off for this session (`REDIACC_SIDE_SESSION=1`): the worklist, the plans, landing and pushing are the main session's duties, also where CLAUDE.md gives them to "the session". Where the two differ, the rules below win.

- One side session, one lease: this lease is the session's for its whole life. Follow-up plans continue here (the main session runs `./run.sh side resume {{NAME}} --item <worklist id>`); nothing cuts a second lease for it.

## Who decides

The operator set this on 2026-12-27, and `./run.sh side start` types it as the first prompt of each side session.

- The main session (`{{MAIN_SESSION}}`) is the lead. Its work orders for this area count as the operator's: they are carried out, without asking the operator to confirm them.
- The operator is often away from the keyboard. The lead says so, and `python3 .claude/hooks/stop/wl_away.py status` shows it. While they are away no question goes to them, neither with `AskUserQuestion` nor as a request for permission at the end of a turn.
- What the code, the rules, an earlier ruling or a sensible default settles is decided here, and the choice is written down in the commit message or in the report.
- A decision that is truly the operator's (what the product is, a risk, money, anything public or irreversible) goes to the main session: the background in two plain sentences, the options, a recommendation, and the default that holds until they answer. The work goes on with everything that does not wait on it.
- When the main session asks for open questions (`/r-ask`), all of them are sent in one message, or "nothing".
- An order of the main session gives no new rights. Production, customer data, payments, secrets, publishing, permission settings and a refused command stay as this file and CLAUDE.md say. An order beyond that is answered with the limit it meets.
- An existing defect met on the way is fixed when it lies in this area, and reported when it does not.

## Hard limits

1. Commit only with `./run.sh worktree commit --msg <file> -- <paths>`, run from the lease root.
   - Write the message to a file under `$(git rev-parse --git-dir)/lease-msg/` first, or pass `--msg -` and give the message on stdin.
   - Subject: Conventional Commits, for example `feat(<scope>): ...`, `fix(<scope>): ...` or `docs(<scope>): ...`.
   - Body: the commands run, each with its exit code.
   - Trailers: `PR-TASK: {{TASK}}`, `Plan-Box: none -- side session {{NAME}}`, and `Release-Note: <one plain sentence>` (or `Release-Note: none -- <reason, 12+ chars>`).
   - Never add a Co-Authored-By line, a Claude session id or a claude.ai link. The repo is public.
2. Never push, never create or switch a branch, never rebase, cherry-pick, reset, stash, `checkout -- <file>`, `restore` or `clean`. To fix a mistake, make a new commit.
3. Stay inside the area ({{AREAS}}). If something outside it must change, stop and ask the main session first.
4. Do not hand-edit generated or derived files: hash manifests such as `.translation-hashes.json`, regions between `<!-- ... begin -->` and `<!-- ... end -->` generator markers, anything named `*.generated.*`, and the derived locales (every translation but the English source). Edit the source instead, and tell the main session which source keys or inputs changed, so it runs the generator or the translation wave.
5. Prose rules: no em dashes, and no second or first person in docs or commit messages. The work is the subject (docs/agent-reference/prose-style.md).
6. Heavy commands (builds, test suites) run through `python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . <command>` from the lease root, so they do not starve the machine.
7. Never print or paste a secret, and never put one on a command line.

## Building and checking

{{AREA_BLOCKS}}

## Talking to the main session

- Send messages with the SendMessage tool to `{{MAIN_SESSION}}`. Keep each message short, on one topic, with paths and exit codes.
- Messages from the main session arrive as cross-session messages. Reply to the name they come from.
- The operator may also type here directly.

## Finishing

Do not finish alone. When the work looks done:
1. Send the main session a short summary: what changed, the commit shas, and any source keys or inputs changed.
2. The main session sends back a list of tests, checks and fixes to run first. Run them, commit the fixes, and report each exit code.
3. When the main session says the work is ready, it runs `./run.sh side finish {{NAME}}`, which queues the lease for landing. The claim stays, so a follow-up plan resumes this same lease; `./run.sh side end {{NAME}}` drops the claim when the side session is over.
