# Preview scripts (visual reference only, never port)

Two scripts that reproduce the target design on the bench (`bench-eu.rediacc.cloud`, an AI chat page) by patching the running app:

| Script | Shows |
|---|---|
| `rdc-themes.js` | Theme submenu in the user menu (System/Light/Dark + 9 styles), the style tokens, run markers on the repo table, state colours from tokens, sidebar 288px, single chevrons, "Install app" in the user menu, the `● v1321` config chip |
| `rdc-chat-simple.js` | Run card tabs (Result · Steps · Output), Breakdown, Copy / Copy (partial), merged result table (captured rows of `rdc machine status hostinger --repositories`), the single chat-settings button with Profile/Model submenus, removal of "Used in this session" and of the approvals row |

## How to run
1. Open a chat on the bench that ran `rdc machine status hostinger --repositories`.
2. DevTools → Console → paste `rdc-themes.js`, then `rdc-chat-simple.js`. Re-pasting is safe (each script cleans up its previous run).
3. Open the user menu (bottom-left) → Theme.

## Why they must not be ported
They hide React-rendered nodes with CSS, click hidden app buttons to reuse behaviour, scan the DOM for text, and use a hard-coded result for the table (after a reload the app keeps only an 8 KB output tail, finding F2). The real implementation is in `reference/code/` and the plans.

## Known preview limits
- The config chip was written after the browser connection dropped and was **not tested live**.
- The approvals chip list and folded older runs are specs only (no data in the session).
- The assistant's "interpret, don't restate" prose is an instruction change, not visible here.
