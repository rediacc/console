# Edits the existing plans need

These edits apply to the four plans the owner shared (PLAN-run-animations, PLAN-settings-ui-components, PLAN-settings-ui-migration, PLAN-settings-ui-gates). Apply each with a dated "(corrected …)" line, as those plans already do.

## PLAN-settings-ui-gates.md
1. **SU8c wording (finding F13).** It reads "Title Case on English headings, labels, buttons and tabs…", but its own control expects "Change Password" to fail, and SU6 says sentence case. Change it to: "**Sentence case** on English headings, labels, buttons and tabs, with a proper-noun list (GitHub, GitLab, Rediacc, Google, Microsoft)…".
2. **SU8a scope.** Add: hard-coded palette classes in run and timing components (`bg-sky-500`, `bg-violet-500`, `bg-amber-500`, `bg-emerald-500`, …) are findings. The timing legend is the first case (F4).
3. **SU8e wiring.** Add `check:ci-theme-contrast` (from PLAN-ui-themes TH6) to the wiring list once that plan lands.

## PLAN-settings-ui-migration.md
4. **Concurrency with run-animations (finding F14).** SU-ME owns `components/ai/timeline/CommandRow.tsx`, `components/ai/chat/SessionRunsPanel.tsx`, `components/console/runs/RunBlock.tsx`, `components/console/StepList.tsx` and `components/console/animations/parts.tsx`, and so does PLAN-run-animations (RA12, RA-SPEC). Add to `Concurrency:` "SU-ME's `components/ai/**`, `components/console/runs/**`, `components/console/StepList.tsx` and `components/console/animations/**` files wait for PLAN-run-animations RA12 and RA-SPEC, then for PLAN-chat-simple CS2 and CS8". Move those files into a dedicated SU-ME sub-batch run last.
5. **SessionRunsPanel.tsx** is deleted by PLAN-chat-simple CS8. Remove it from SU-ME's Owns when CS8 lands.

## PLAN-run-animations.md
6. **D6 / RA12.** "StepBreakdown and StepTimingPanel stay as the timing view." Keep that, and add: the Step timings dialog opens from the run card's **Breakdown** button (PLAN-chat-simple CS2), and the side panel that also opened it is removed (CS8).
7. **RA12 state colors.** StepList draws done, failed and retrying states with state tokens, never `bg-primary` (PLAN-ui-themes TH3, finding F3).
8. **RA-BASE domain layer.** Add `--run-failed` and `--run-cancelled` next to the existing `--run-original/fork/partial`, and the run-marker shapes (dashed + ⑂, hatched, ✕, dotted + struck) to the shared glyphs, so meaning never depends on color (PLAN-ui-themes TH2).
9. **Host placement.** The RunAnimation host renders inside the run card's **Result** tab while a run is in progress (decision C11). When it finishes, the result replaces it, with "Show animation" to replay.
10. **Package principle 7** (in `agent/programs/run-animations/package/docs/01-principles.md`): replace "Objects keep fixed colors" with "**Objects keep fixed meaning: color + shape + label**; the color list is the default palette, and a monochrome theme keeps the meaning through shape and label."

## PLAN-settings-ui-components.md
11. **SU2/SU5.** No change is required. Note that run-card status badges use `StatusBadge` tones, and those tones read state tokens that the themes override.
