# PLAN: Console command form layout -- side labels right-aligned against their fields, the field description behind an info icon while enforced rules stay visible, and the machine, repository and storage fields first, for every contract-generated command form

Status: approved -- operator rulings ASKED:2026-12-01 (worklist #1333ac9c): side labels right-aligned in a fixed column with labels on top below md, the description in an accessible info popover opened on hover, focus and tap while validation errors and enforced format rules stay visible, and the order machine, repository, storage, then the rest, decided once in the contract-to-form mapping by field kind
Depends-On: no-dep -- the form component and its mapping layer already exist; this only reshapes them
Owner: d778be9d
Owns: agent/plans/PLAN-console-form-layout.md, private/account/web/src/lib/contract-form.ts, private/account/web/src/lib/__tests__/contract-form*.test.ts, private/account/web/src/components/console/CommandForm.tsx, private/account/web/src/components/console/FieldInfo.tsx, private/account/web/src/components/console/__tests__/command-form-layout.test.tsx, private/account/web/src/i18n/locales/*/console.json
Concurrency: parallel -- one writer for L1 to L5 (one file set); disjoint from the live writer on the Runs dock prompt, the AI chat page, components/Layout.tsx, pages/console/ConsoleGate.tsx, components/console/command-line/**, components/ai/** and pages/console/AiChat.tsx
Live-Proof: bench -- a contract-generated command form (repo up) on the eu bench shows side labels, the info popover and the machine, repository order
Priority: P2 -- every command form in the web console is the console's main input surface, and today each label and helper line costs a row of its own

## Context

1. Every command form is drawn by one component, `CommandForm` (private/account/web/src/components/console/CommandForm.tsx), from `fieldDescriptors(entry)` in private/account/web/src/lib/contract-form.ts. That file and contract-context.ts are the only bridge between the contract and the UI: no `.tsx` names a specific command.
2. Today each field is a `FormItem` with the label (`--flag` or `<positional>` in mono) on its own row, the control under it, a `FormDescription` under almost every field and the `FormMessage` last. `FormControl` sets `aria-describedby` to the description id (plus the message id on error).
3. `fieldDescriptors` orders positionals first, then options, which is also the order `buildCliCommand` and `buildExecParams` rely on for the CLI line and the wire bags, so a display order must be a separate step, never a change to `fieldDescriptors`.
4. Resource kinds (`ResourceKind`, packages/shared/src/cli-contract/types.ts) are machine, repo, datastore, cluster, provider, container, template, snapshot, job, strategy and artifact. There is no `storage` kind: the storage a repository lives on is the `datastore` kind (positional `datastore-ref`, option kinds `datastore`), so "storage" in ruling 3 maps to `datastore`.
5. The form enforces exactly: required (zod `min(1)` / enum), numbers (`z.coerce.number`), closed choices (a Select) and the list separator (`listHint`, shown under list fields). `FormatHint` is documented as cosmetic and unenforced, so a format hint is not a rule today.
6. The render gate `web/src/components/console/__tests__/contract-coverage.test.tsx` mounts the form for every command and asserts one labelled control per field via the first `<label>` inside `[data-console-field]`.

## Rulings

> 1. Side labels, right-aligned: a fixed label column on the left (about 10rem), each label right-aligned against its field, the value on the right; long flag names wrap inside the column; phones (below the md breakpoint) fall back to labels on top. Applies to Advanced options too.
> 2. The field description moves into an info icon beside the label, opened on hover, keyboard focus and tap (a real accessible popover/tooltip, reachable by keyboard and touch, `aria-describedby` wiring kept). Validation errors and any format rule the field enforces stay visible under the field (distinguish via the contract: a description is "what it is"; an enforced pattern/format/range message is a rule).
> 3. Field order: the machine field first, the repository (ref / repo positional) second, storage third, then the rest in the command's own order. Implement it once in the contract-to-form mapping (`web/src/lib/contract-form.ts`, which with `contract-context.ts` is the only allowed bridge -- no `.tsx` may name a specific command), keyed by the contract's field kinds, not by command names.

ASKED:2026-12-01 (worklist #1333ac9c). Sources the operator cited: Workday Canvas and PatternFly (side labels for dense forms, top on mobile), NN/g tooltip guidelines and MetLife (essential info stays visible), PatternFly helper text (format rules visible, "what it is" in a popover), Genesys (no hover-only).

## Design

1. **Layout.** Each `FormItem` becomes a grid row from md up: `md:grid-cols-[10rem_minmax(0,1fr)]` with a column gap. The label cell is right-aligned (`md:justify-end md:text-right`), lets a long flag wrap (`break-all` on the mono flag), and holds the label plus the info button side by side; the value cell holds the control, then the visible rules, then the validation message. Below md the row is one column with the label on top. Common and advanced fields share the one `renderField`, so Advanced options get the same layout.
2. **Info popover.** A new `FieldInfo` component (components/console/FieldInfo.tsx) renders an icon button (lucide `Info`) beside the label, never inside the `<label>`, with an accessible name `About <flag>` from a new `console:fieldInfoLabel` key. It is a Radix Popover opened on mouse hover (pointer type mouse), on keyboard focus and on click or tap (tap toggles); Escape and an outside press close it, focus stays on the button (`onOpenAutoFocus` prevented). The popover body is the translated description.
3. **aria wiring kept.** The `FormDescription` stays in the DOM as `sr-only` text with its existing id, so the control's `aria-describedby` still names the description, and the info button carries `aria-describedby` to the same id. The visual copy lives only in the popover.
4. **Rules from the contract.** `FieldDescriptor` gains `rules: FieldRule[]`, built in contract-form.ts from what the form actually enforces: a list field carries the `list-separator` rule (the existing `listHint`). The renderer shows each rule as visible helper text under the control, mapped to an i18n key in one table. A format hint stays out of `rules` until the form validates it, because Context 5 says it is cosmetic; the first validated format adds one rule kind and lights up everywhere.
5. **Order.** `orderedFields(fields)` in contract-form.ts sorts by a rank read from `field.kinds`: `machine` 0, `repo` 1, `datastore` 2, everything else 3, stable within a rank, so the rest keep the command's own order (positionals, then options). `CommandForm` renders `orderedFields(fieldDescriptors(entry))`, split into common and advanced after ordering. `fieldDescriptors`, the CLI line and the wire bags keep their order.
6. **Strings.** One new key, `console:fieldInfoLabel` (`About {{name}}`), in en and naturalized into the 12 other locales; hashes regenerated with `npm run i18n:generate-hashes -- --surface account-web` from the console root.

## Boxes

- [x] L1 [writer] Ordering: `orderedFields` in contract-form.ts (Design 5) and `rules` on `FieldDescriptor` (Design 4); unit tests show machine, repo, datastore, then the rest in contract order for a fixture command and for `repo up`, and that `fieldDescriptors` and `buildCliCommand` order are unchanged. Accept: `(cd private/account/web && npx vitest run src/lib/__tests__/contract-form-order.test.ts)` rc 0
    (ticked) 2026-12-01T05:58:39Z by d778be9d: landed account e6e88508 b6de9ffa, gitlink commit:a80a8ad878; web vitest 33 files 697 tests rc=0
- [x] L2 [writer] Side-label layout in CommandForm (Design 1) for common and advanced fields. Accept: the L4 layout test rc 0 and `contract-coverage.test.tsx` rc 0
    (ticked) 2026-12-01T05:58:41Z by d778be9d: landed account e6e88508 b6de9ffa, gitlink commit:a80a8ad878; web vitest 33 files 697 tests rc=0
- [x] L3 [writer] `FieldInfo` popover (Design 2, 3) and the visible rule lines (Design 4) in CommandForm. Accept: the L4 info and rule tests rc 0 and `contract-coverage.test.tsx` rc 0
    (ticked) 2026-12-01T05:58:42Z by d778be9d: landed account e6e88508 b6de9ffa, gitlink commit:a80a8ad878; web vitest 33 files 697 tests rc=0
- [x] L4 [writer] Component tests in command-form-layout.test.tsx: the label cell and value cell per field, the order in the DOM, the info button opening on focus and on click with the description text present, the control and button `aria-describedby` naming the description id, and a list field's separator rule visible without opening anything. Accept: `(cd private/account/web && npx vitest run src/components/console/__tests__/command-form-layout.test.tsx src/components/console/__tests__/contract-coverage.test.tsx)` rc 0
    (ticked) 2026-12-01T05:58:43Z by d778be9d: landed account e6e88508 b6de9ffa, gitlink commit:a80a8ad878; web vitest 33 files 697 tests rc=0
- [x] L5 [writer] i18n: `fieldInfoLabel` in en and the 12 other console.json locales, naturalized per docs/i18n/CONVENTIONS.md, hashes regenerated. Accept: `npm run check:ci-i18n-hashes` rc 0, `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-i18n-account-key-usage` rc 0
    (ticked) 2026-12-01T05:58:45Z by d778be9d: landed account e6e88508 b6de9ffa, gitlink commit:a80a8ad878; web vitest 33 files 697 tests rc=0
- [x] LP-bench [live] Deploy the account Worker to the eu bench, open https://bench-eu.rediacc.cloud/account/console/cmd/repo/up?ref=mail%3Atestb%40hostinger at desktop and phone widths, and see labels right-aligned beside their fields (on top at phone width), the machine field above `<ref>`, the info popover opening on hover, Tab focus and tap, and the list separator rule visible. Accept: screenshots and `live_proof record`
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:52Z by d778be9d: tick-proven: live-proof lp-e566a4f84466 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- A popover-only description hides essential guidance: only "what it is" moves; every enforced rule and every validation error stays visible (Design 4).
- A display reorder leaking into the CLI line: ordering is a separate step after `fieldDescriptors`, and L1 holds the CLI line order with a test.
- Hover-only access: focus and tap open the popover too, and L4 drives both.
