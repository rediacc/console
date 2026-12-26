# Decisions

The product owner answered every question below on 2026-12-06, picking from the options listed. The **chosen** option is binding. The others are recorded so nobody reopens them by accident. "(A)" marks an assumption made without asking; flag it if the code argues otherwise.

## Themes

| # | Question | Chosen | Also considered |
|---|---|---|---|
| T1 | How many switches for appearance? | **One Theme list, VS Code style:** System, Light, Dark, then "Dark styles" and "Light styles" | Separate Light/Dark/System toggle plus a Style picker |
| T2 | Where does it live? | **A submenu in the bottom-left user menu, built like Language** (row: palette icon, "Theme", current value) | A floating picker; a wide inline list in the menu |
| T3 | Which styles? | **Watcher, Watcher · Red (dark), Phosphor, Phosphor · Amber, Grid, Macrodata, Haze (dark); Skytower, Warmth (light)** | More styles were merged into these; nine is the set |
| T4 | Watcher · Red light or dark? | **Dark** | Light (white, black, red); both |
| T5 | Watcher's corner brackets | **Keep** | A focus ring; no effect |
| T6 | Rename Skytower / Macrodata? | **No, ordinary words** | Glass/Horizon; Ledger/Tidewater |
| T7 | Film or show names anywhere? | **Never** (UI, code, docs) | Short names or "inspired by" tooltips were rejected after legal review |
| T8 | Translate theme names? | **No.** Names stay as is in all 13 locales; only System, Light, Dark and the section labels are translated | Translate all |
| T9 | Run objects across themes | **Color + shape + label in every theme**; colors keep their meaning, and monochrome is allowed because shape and label carry it | Color only; shapes only in monochrome themes |
| T10 | Where is the theme stored? | (A) **Per-account preference**, with this device's choice as a fallback | Per device only |
| T11 | Run-marker legend in the menu | **No.** The rule lives in the docs, and the menu shows themes only | A legend at the bottom of the Theme submenu |

## Chat: simple by default

| # | Question | Chosen | Also considered |
|---|---|---|---|
| C1 | Global Simple/Advanced toggle? | **No.** Everything is simple, and advanced is one click away | A mode switch in the chat header |
| C2 | How a finished run card looks | **Compact for the latest run; older runs fold to one line** | Always one line; always the full card |
| C3 | The repeated question and "Ask" badge in the card | **Remove both** | Tooltip; keep |
| C4 | Card details | **Tabs always visible: Result (default) · Steps · `<time>` · Output** | A "Ran 1 command ›" row that reveals tabs; separate expanders; side panel; popover |
| C5 | Tab names | **Result · Steps · Output** | Result · Steps · Raw; Table · Steps · Output; Result · Steps · JSON |
| C6 | The step timings dialog (Timeline, By place pie, Steps) | **Keep, opened by a "Breakdown" button at the right of the tab row** | Only from the side panel |
| C7 | Copy for Output | **Yes, a "Copy" button on the Output tab; "Copy (partial)" when only the tail exists** | None |
| C8 | Result tables | **Merged columns (Repo · State · Used), all rows**; near-full highlight at ≥ 70% | Top 5 plus "show all"; all 8 columns; side panel |
| C9 | Prose after a table result | **Interpret only:** counts, exceptions, a suggested next step | Restate the table; no prose |
| C10 | Failed, retrying or cancelled runs | **Open on Steps at the failing step, with the error inline; never fold** | Same as success; open on Output |
| C11 | While running | **The Result tab shows the run animation; the result replaces it at the end, with "Show animation" to replay** | Steps tab while running; a spinner |
| C12 | "Used in this session" side panel | **Remove completely, with its header toggle** (Breakdown covers its only unique feature) | Closed slim list; runs in the title menu; keep |
| C13 | Approvals | **Asked in the chat** (Allow once / Always here / Deny). After "Always", an input chip "Auto-approve: N commands" **opens the list, with ✕ per command** | Always-visible row above the input; settings only; chip without a list |
| C14 | The Profile and Model dropdowns | **One square settings button**, menu rows **Profile › and Model ›** as side submenus; older models folded under "Older models (n)" | Square icon per dropdown; icon + short label |

## App chrome

| # | Question | Chosen | Also considered |
|---|---|---|---|
| A1 | Sidebar width | **288px** (measured on claude.ai at the same window size); 256px before | none |
| A2 | Chevrons on the workspace and user menus | **A single down chevron** (was up-and-down) | none |
| A3 | Floating "Install app" box | **Move it into the user menu** as "Install app" above Sign out, shown only while installing is possible | Keep floating |
| A4 | Top right "🔒 Org config · v1321" plus "🔒 Lock config" | **One chip `● v1321` (filled dot = unlocked, hollow = locked) that opens a small menu:** title, status with the auto-lock note, and "Lock now" | Chip plus icon lock button; chip that locks on click |

## Package

| # | Question | Chosen |
|---|---|---|
| P1 | Contents | **One zip**: themes, the chat work, findings, and plan conflicts. It includes code samples, because the real source differs from the preview |
| P2 | Plans | **Draft plans** (`plans/`) in the repo format, plus the edits the existing plans need |
