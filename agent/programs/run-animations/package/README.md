# rdc run animations: handoff package

This package is for the local AI agents that will build per-command run animations for the Rediacc console (the AI chat run cards, and anywhere else a `rdc` command run is shown).

It was written from **outside the codebase**, by looking at the bench console (`bench-eu.rediacc.cloud`), its terminal and the public docs, and by building throwaway prototypes in the browser. **Treat everything here as predictions, not facts.** Command names, step names, data fields and the execution model have changed since the public docs were written, and many commands have been renamed. The real source code always wins. Where it disagrees with this package, follow the code and update the spec.

## What we want

- **An animation for every command**, built from the real code of that command, so that the user sees what is happening, what is coming and what is left.
- **Honest pictures.** Real names, ids, sizes and timings, taken from the run. Nothing invented: no fake progress, no made-up ETAs, no "done" before the backend says so.
- **One shared system.** About 12 animation families render every command from a declarative spec. There's one spec per command and no hand-made animation code per command.
- **A CI check** that lists which commands are still missing a spec or an implementation, and fails if that list grows. It shrinks to zero as the work is done.
- **Parallel work.** Several agents can work at once, split by family (see `docs/06-agent-workflow.md`).

## The system decides

The design decisions in `docs/02-decisions.md` were scored by reviewers and are the **recommended defaults**. They are not orders. For each command, the implementing agent checks the real code and decides:

- whether the default fits,
- whether the backend has to change first (for example, to emit progress events),
- or whether the command needs a variant.

Every decision that departs from a default is written into the command's spec under `decisions`, with the reason.

## Contents

| Path | What it is |
|---|---|
| `docs/01-principles.md` | The design rules every animation must follow |
| `docs/02-decisions.md` | 18 design decisions, the options, their scores and the chosen defaults |
| `docs/03-event-contract.md` | Proposed run-event contract (step start/end, progress, retry, cancel, left-behind check), built on the existing async job model |
| `docs/04-families.md` | The ~12 animation families: visual vocabulary, required data, states |
| `docs/05-spec-format.md` | How to write a per-command spec, and the meaning of each status |
| `docs/06-agent-workflow.md` | Discovery, the per-command loop, parallel agents, definition of done |
| `docs/07-observations-from-bench.md` | What we saw on bench: real run data, current UI, CSP, docs vs terminal |
| `docs/08-agent-prompts.md` | Starter prompts for the discovery, foundation, track and review agents |
| `schema/` | JSON Schemas for command specs and run events |
| `specs/families.json` | Family definitions |
| `specs/commands/*.json` | One spec per command: 100 predicted drafts, 2 worked examples (`repo.fork`, `repo.push`) |
| `ci/` | Coverage checker (Node, no dependencies), baseline ratchet, example workflow |
| `reference/prototypes/` | The browser prototypes (v1 fork, v1 push, v2 push with all scored options), runnable from `index.html` |
| `reference/code/` | TypeScript sketches: types, a pure timeline reducer, a step-list component |
| `data/` | Command inventory as seen from outside, and a real run fixture for `repo fork` |

**Everything in `reference/` is for reference only.** The real source code is different: different framework details, names and structure. Take the ideas, not the code.

## Where to start

1. Read `docs/01-principles.md` and `docs/06-agent-workflow.md`.
2. Do the discovery tasks in `docs/06-agent-workflow.md` (find the async execution model, the step-timing source, the command registry and the run card component).
3. Wire up `ci/check-animation-coverage.mjs` to the real command registry and commit the first baseline.
4. Build the shared pieces once: event contract, timeline reducer, step list, and the families used by P1 commands.
5. Then go command by command, in parallel by family, P1 first.

To see the prototypes, open `reference/prototypes/index.html` in a browser.
