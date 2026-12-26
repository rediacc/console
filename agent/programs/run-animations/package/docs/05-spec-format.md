# Per-command spec format

There's one JSON file per command in `specs/commands/`. The file name is the command with dots, for example `repo.fork.json` or `backup.snapshots.delete.json`. The schema is `schema/command-animation.schema.json`. CI validates every spec against it.

## Status, from first to last

| Status | Meaning | Who sets it |
|---|---|---|
| `predicted` | Generated from outside the codebase (this package). It may be wrong about names, steps and data | This package |
| `verified` | An agent has read the command's real code: the steps, internal steps, data fields and end states match it. `backendGaps` lists what's missing | The implementing agent |
| `implemented` | The family renders this command from the spec and live events, and the snapshot tests pass | The implementing agent |
| `excluded` | Deliberately no animation (for example an internal command). `reason` is required | A human reviewer |

CI requires `steps`, `endStates` and `source.files` for `verified` and above. It requires `tests` for `implemented`.

## Fields

```jsonc
{
  "command": "repo fork",                    // as in the real command registry
  "aliases": ["repo clone"],                 // old names, renames
  "status": "predicted",
  "family": "cow-clone",
  "priority": "P1",                          // P1 first
  "destructive": false,
  "preview": "none",                         // none | destructive | cross-machine
  "cancel": "none",                          // none | backend-abort
  "retry": "whole-command",                  // whole-command | resume | none
  "steps": [
    {
      "id": "reflink",
      "title": "Reflink the {imageSize} image",  // plain language, with {placeholders} filled from data
      "detail": "Fork points at the same blocks, nothing copied",
      "internal": ["Cow reflink"],               // real internal step names from the code
      "beats": ["identity"],                     // optional sub-beats with no timing of their own
      "progress": "none"                         // none | bytes | items
    }
  ],
  "data": {                                  // where each placeholder comes from
    "imageSize": { "from": "machine-state", "path": "repo list → size_human", "required": true }
  },
  "endStates": {
    "succeeded": { "badge": "stopped", "summary": "{name}:{tag} created on {machine} · stopped · 0 B copied", "next": "repo up {name}:{tag}@{machine}" },
    "failed":    { "leftBehind": "backend-check", "cleanup": "repo delete {name}:{tag} -m {machine}" },
    "cancelled": null
  },
  "task": { "partOf": ["cross-machine fork"] }, // optional, for multi-command tasks
  "decisions": [],                           // where this command departs from 02-decisions.md, and why
  "backendGaps": [],                         // events or data the backend doesn't provide yet
  "source": { "files": [] },                 // real code files this spec was verified against
  "tests": { "fixtures": [], "snapshots": [] },
  "notes": []
}
```

## Writing good steps

- Use 3–6 steps. Each must map to at least one real internal step. A step with no timing of its own becomes a `beat` of a neighboring step.
- Write titles as verbs in plain language, with the user's own objects: "Send mail:falcon", not "rsync transfer".
- Keep internal names exactly as the code emits them, so the nested view and the old timeline bar match.
- Mark `progress: "bytes"` only if the backend really reports bytes for that step. Otherwise record it in `backendGaps`.
