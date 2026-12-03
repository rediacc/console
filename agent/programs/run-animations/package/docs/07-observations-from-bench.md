# Observations from bench (3 December 2026)

These notes come from the bench console (`bench-eu.rediacc.cloud`) and its terminal. Bench is newer than the public docs.

## Current run card

- While running: a generic "Working" placeholder for about 5 s (a square plus a sliding bar). For `repo fork` only, it then shows a small three-icon picture labeled "Cloning with copy-on-write". Both disappear when the run ends.
- After the run: status pill, a colored timeline bar of internal steps with a legend, an expandable list of step timings, and the JSON output.
- The side panel "Used in this session" counts commands and repeats the timeline bar for each run.
- The AI shows a confirmation form before running (prefilled fields, "Skip this command", Submit / Cancel), and offers follow-up buttons such as "Reconcile config with hostinger".
- The terminal prompt has the `rdc` prefix built in, with autocomplete and a docs pane, and marks destructive subcommands.

## Real run: `rdc repo fork mail@hostinger --tag falcon`

| Internal step | Time |
|---|---|
| Config | 0 ms |
| SSH connect | 0 ms |
| Renet provision | 890 ms |
| Machine verify | 2 ms |
| Renet run | 409 ms |
| Cow sync | 155 ms |
| Cow reflink | 1.7 s |
| License | 4.2 s |
| Step claim | 1.1 s |
| Account server | 240 ms |
| Routing | 121 ms |
| Executor start | 54 ms |
| AI turn | 3.3 s |

- Result: `mail:falcon`, GUID `87fed63a-2f6f-53ed-9440-ecedd2c0afd4`, machine `hostinger`, parent `mail`.
- `repo list --machine hostinger` showed:
  - `mail`: GUID 24effd58…, 6.0 GB image, 4.2 GB used, mounted, 2 containers, network_id 3264.
  - Existing forks of `mail`: `pre-cve-20261120`, `test`, `test2`.
  - Every fork has `is_fork: true` and `grand_guid` = mail's GUID.
- Machines in the config: `hostinger` (2a02:4780:c:e9b5::1), `l1vm` (192.168.111.11), `test1` (127.0.0.1).
- The fixture is in `data/fixtures/repo-fork-real-run.json`.

## Constraints in the page

- **Trusted Types:** assigning `innerHTML` throws, and new policies are disallowed. The prototypes had to build their DOM node by node. Real code should render through the framework.
- One of our prototype patches (a MutationObserver that wrote to the node it watched) froze the tab in an endless loop. Never observe-and-write the same node.

## Docs vs terminal (bench)

| Item | Terminal | Public docs |
|---|---|---|
| repo freeze / thaw | yes | no |
| repo route switch / reset | yes | no |
| repo privilege | yes | listed as "permission" |
| machine provider | no | yes |

The product owner says many commands were renamed and the website docs can only be checked against local code. **Go by the code.**

## From the docs: cross-machine fork

This takes three commands: `repo fork <parent> --tag <name>`, then `repo push <fork> --to <machine>`, then `backup restore <fork> --as <name> -m <machine> --up`. According to the docs, a push alone isn't enough. That is the case for the two-level progress (task header plus per-command steps) and the "Continue" button.
