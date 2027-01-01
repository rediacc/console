# Agent workflow

## 1. Discovery (read the code first)
Every name below was observed in the **rendered DOM** of the bench build, not in source. Find the real source for each:

| Look for | Seen in the DOM as | Likely place |
|---|---|---|
| User menu and the Light/Dark/System toggle group | `[role=menu]` with `[data-slot=toggle-group]`; Language as `[data-slot=dropdown-menu-sub-trigger]` | `components/sidebar/NavUser.tsx` |
| Workspace switcher chevron | `button[aria-label="Open workspace menu"] svg.lucide-chevrons-up-down` | `components/sidebar/WorkspaceSwitcher.tsx` |
| Sidebar width | `[data-slot=sidebar-wrapper]` style `--sidebar-width: 256px` | `components/AppSidebar.tsx` or `components/ui/sidebar.tsx` |
| Theme CSS variables | `:root` and `[data-theme="dark"]` with `oklch()` values, `--run-original/fork/partial` | `styles/app.css` |
| Run card | `article > header(p + badge "Ask") + ul > li` with `code`, status badge, "19 rows", chevron "Show/Hide output", `div.mt-1` (collapsed bar + legend), `div.mt-2` (bar button "Show step timings", legend `ul`, `ol[aria-label=Steps]`), `pre` (output tail) | `components/ai/timeline/Cards.tsx`, `CommandRow.tsx`, `components/ai/chat/UserRunCard.tsx` |
| Step timings dialog | `[role=dialog]` "Step timings" with tabs Timeline, By place, Steps | `components/console/StepTimingPanel.tsx`, `StepBreakdown.tsx` |
| Side panel "Used in this session" | `aside` with an `h2`, sections Commands and Runs; header toggle `button[aria-label="Used in this session"]` | `components/ai/chat/SessionRunsPanel.tsx` |
| Composer selects | two native `<select>`s: effort ("Profile default", low…max) and model (values with a `\u0000` prefix) | `components/ai/chat/Composer.tsx`, `ModelPicker.tsx` |
| Approvals row | "Remember approvals of this command in this conversation [Only this time ▾]" | `components/ai/chat/Composer.tsx` or `ConversationView.tsx` |
| Install prompt | `div.fixed.bottom-14.end-3` with "Install app" and `button[aria-label=Dismiss]` | `sw/InstallPrompt.tsx` |
| Org config label and lock button | `span.truncate` "Org config · v1321"; `button[aria-label="Lock config"]` with the 30-minute tooltip | the app header, near `components/console/ConfigUnlock.tsx` |

## 2. Order of work
1. **Blocking findings first:** F2 (keep the structured result after a reload), F3 (state colors), F1 (self-corrections).
2. **Tokens:** the domain layer (`--run-failed`, `--run-cancelled`), the theme specs into CSS, and the gate wired in. This is independent of the UI files.
3. **App chrome:** sidebar width, chevrons, Install app, config chip, panel removal. These are small, isolated files.
4. **Theme menu** in NavUser: delete the toggle group and add the Theme submenu.
5. **Run card** (after RA12/RA-SPEC land, or coordinated with them: same files): tabs, Breakdown, Copy, states, merged result tables on DataTable.
6. **Composer:** the settings button, approvals in the chat, and the chip with its list.
7. **i18n:** new English keys (`reference/code/i18n/en-keys.json`) and the 12 locales. Theme names are not translated.

## 3. Using the references
- `reference/preview/*.js` reproduce the target look on the bench. Paste them into DevTools on a chat page (see `reference/preview/README.md`). **Never port them.** They hide React-rendered nodes, click hidden buttons and monkey-patch a running app.
- `reference/code/` shows the intended structure in the repo's conventions. Adapt names, imports and component APIs to the real code (DataTable, StepList, Select, the DropdownMenu wrappers).
- `reference/screenshots/` are the acceptance pictures. Match the layout and behavior, not pixel values.

## 4. Definition of done (per change)
- Implemented in the source, not hidden or patched. Removed UI is deleted.
- Tokens only. No hex outside `styles/app.css`, no arbitrary Tailwind values, no `innerHTML`.
- `node ci/check-theme-contrast.mjs` passes, and the baseline only shrinks.
- Keyboard and screen reader: tabs, menus and submenus are operable, names come from visible labels, and `aria-expanded`/`aria-selected` are correct.
- Every new English string has an i18n key in all 13 locales.
- Bench live proof: before and after screenshots of the same conversation, in Light and in one dark style.
