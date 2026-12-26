# Findings

Found while building and testing the preview on the eu bench (2026-12-06). "Blocking" means the design above can't ship correctly without it.

| # | Finding | Evidence | Severity | Suggested fix |
|---|---|---|---|---|
| F1 | **The assistant posts internal self-corrections** ("I filled in that table without reading the stored result, so I can't vouch for it…" then "Here is a correction…") | conversation "can you list hostinger machine repos?" | High (trust) | The UI renders the tool's table before the model has seen the result, and the model "confesses". Give the model the result before any answer renders, or tell it the table was system-rendered. Drop or regenerate final messages that start with a correction about earlier turns |
| F2 | **After a reload the result is gone:** the card shows only an 8 KB output tail (exactly 8192 characters), which is **not valid JSON**; the live table cannot be rebuilt | Output tab after reload; `JSON.parse` fails at position 26 | **Blocking** for the Result tab | Keep the structured result (or a typed, bounded summary of it) with the run, or re-fetch it on demand. Respect the D1 budget (PLAN-console-run-index D2/D3 keep only an 8 KB tail today) |
| F3 | **Success painted with the accent:** StepList done icons and duration bars use `bg-primary`; in red-accented themes success looks like failure | step list in Watcher · Red | High | Use state tokens (`--success`, a neutral bar token). Gate rule R4 |
| F4 | **Hard-coded timing colors:** the timing bar and its legend use fixed Tailwind palette classes (`bg-sky-500`, `bg-violet-500`, `bg-amber-500`, `bg-emerald-500`, …) | legend `li > span.size-2.rounded-sm.bg-*-500` | Medium | Tokens (SU8a should catch it). The bar and legend are removed from the card; the Breakdown dialog's colors need tokens too |
| F5 | **Collapsed cards still show the timing bar and legend** (`li > div.mt-1`) | after reload | Medium | Removed by this design |
| F6 | **Mixed size units:** Used `5.9G (51%)` vs Size `12 GB` in the same row; Used also wraps to two lines | repo table | Medium | One formatter and one unit (SU7 decided this for Settings) |
| F7 | **"Close to full" without a threshold:** the assistant calls 72–73% "close to full" | prose | Low | Define the threshold (this design: ≥ 70% highlighted) and let the prose use it |
| F8 | **The approval row shows for read-only commands:** "Remember approvals of this command…" sits above the input for `machine status` | composer | Medium | Ask only when a command needs approval (C13) |
| F9 | **Chats stay "Untitled":** five recents and one pinned | sidebar | Medium | Auto-title generation fails or never runs for some conversations |
| F10 | **Model option values carry a hidden null prefix:** `"\u0000claude-fable-5-2"` | model `<select>` options | Low | Find where the sentinel comes from; a `startsWith('claude-')` check fails on it |
| F11 | **Item names announced from `title`:** in the preview, theme items were announced as "Dark style" instead of their names | accessibility tree | Low (preview) | Use the visible label as the accessible name; descriptions go in `aria-description` |
| F12 | **The duplicated question** in the run card header with an "Ask" badge | card header | Low | Removed by C3 |
| F13 | **Plan text conflict:** PLAN-settings-ui-gates SU8c says "Title Case on English headings…", while SU6 and SU8c's own control ("Change Password" must fail) mean **sentence case** | plans | Medium | Fix the SU8c wording (see `plans/EDITS-existing-plans.md`) |
| F14 | **Plan ownership overlap:** SU-ME (settings-ui migration) and RA12/RA-SPEC (run-animations) both own `CommandRow.tsx`, `SessionRunsPanel.tsx`, `RunBlock.tsx`, `StepList.tsx` and `animations/parts.tsx`; neither plan's `Concurrency:` line orders against the other | plans | Medium | Add the ordering (see `plans/EDITS-existing-plans.md`) |
