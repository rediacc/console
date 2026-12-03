# Starter prompts for local agents

Copy these when you start agents. Each agent should read `README.md`, `docs/01-principles.md` and `docs/06-agent-workflow.md` first. Run phase 0 alone; after phase 1, tracks A–F can run in parallel.

## Phase 0: discovery agent

> You are preparing per-command run animations for the rdc console. Read `rdc-run-animations/README.md` and `docs/06-agent-workflow.md`. Do the phase 0 discovery tasks against the real code and write `specs/DISCOVERY.md`: the command registry and how to list it, the async execution and job model, where internal step timings are emitted and how they reach the UI, the run card / Runs panel / confirmation form components, which jobs can be cancelled or resumed, the unexplored subcommands, and the command renames compared with `data/command-inventory.tsv`. Don't change behavior. Where the package's predictions are wrong, say so plainly.

## Phase 1: foundation agent

> Read the package and `specs/DISCOVERY.md`. (1) Wire `ci/check-animation-coverage.mjs` to the real registry, rename or alias the predicted specs to the real command names, add specs for commands the package missed, and commit the baseline. (2) Extend the existing step-timing path with the run events in `docs/03-event-contract.md`, starting with run.planned, step.started and step.ended, and store them with the job. (3) Build the pure timeline reducer (see `reference/code/timeline-reducer.ts`) with fixtures from real runs. (4) Build the shared step list, progress bar, task header, one-line result, failure/cancel/retry states, narrow layout, aria-live and reduced motion, and replace the generic "Working" placeholder for every command. Follow `docs/01-principles.md`. The reference code is only a sketch.

## Phase 2: track agent (one per track A–F)

> You own track <X> from `docs/06-agent-workflow.md`: families <families>, commands <list>, P1 first. For each command, follow the per-command loop: read the real code, move its spec from predicted to verified (steps mapped to real internal steps, data sources, end states, failure and cancel frames, `decisions`, `backendGaps`, `source.files`), add backend events if needed or accept the indeterminate state, record fixtures, render through your family component, add snapshot tests (light, dark, narrow, reduced motion, failure), set the status to implemented and shrink the CI baseline. Edit only your own specs and family. Ask the foundation owner for changes to shared components. Never invent numbers. Never run destructive commands against production repos; use test machines and throwaway forks.

## Review agent (optional, per PR)

> Review this animation PR against `docs/01-principles.md` and the command's spec. Check that: every step maps to real internal steps; no numbers are invented; failure, cancel and retry frames exist and "left behind" comes from a backend check; the end state and next command are shown; narrow, dark, reduced-motion and aria-live all work; the spec status and CI baseline are updated. List concrete problems only.
