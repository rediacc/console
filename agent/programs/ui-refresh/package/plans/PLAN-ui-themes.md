# PLAN: UI themes -- one Theme list (System, Light, Dark and nine styles) in the user menu, themes as data on the existing tokens, the run-object domain layer with colour + shape + label, state colours from state tokens, a contrast gate with a shrink-only baseline, and the bench live proof

Status: draft -- owner decisions T1 to T11 and A1 to A4 given on 2026-12-06 (rdc-ui-refresh/docs/02-decisions.md); needs the repo's ASKED approval before work starts
Owner: TBD
First-Seen: 2026-12-06
Updated: 2026-12-06
Priority: P3 -- opt-in styles; the state-colour fix (TH3) is P2 because success reads as failure in red-accented styles
Depends-On: PLAN-settings-ui-components.md#SU0 (token inventory), PLAN-settings-ui-gates.md#SU8a (style-token gate)
Concurrency: parallel -- TH1, TH2 and TH3 at once (disjoint files); TH4 after TH1; TH5 after TH1 and TH4; TH6 after SU8e wiring conventions; the live box last
Owns: agent/plans/PLAN-ui-themes.md, private/account/web/src/styles/themes.generated.css, private/account/web/src/styles/theme-effects.css, private/account/web/src/styles/run-markers.css, private/account/web/src/lib/theme/themes.ts, private/account/web/src/lib/theme/useThemePreference.ts, private/account/web/src/components/sidebar/ThemeSubmenu.tsx, private/account/web/src/components/sidebar/NavUser.tsx, private/account/web/src/components/console/StepList.tsx (state colours only, coordinated with RA12), specs/themes/*.json (location to decide), scripts/gen/gen-theme-css.mjs, scripts/gates/check-theme-contrast.mjs, .ci/config/theme-contrast-baseline.json, private/account/web/src/i18n/locales/*/common.json (theme keys)
Live-Proof: bench -- every style applied on the eu bench to one chat with a run card, screenshots per style, the gate green

## Rulings

- T1 to T11 (owner, 2026-12-06): one Theme list in a user-menu submenu like Language; nine named styles; Watcher · Red dark; brackets kept; no film or show names anywhere; names not translated; run objects carry colour + shape + label; no legend in the menu; preference per account with a device fallback (assumption).
- Settings-ui R2 applies: Tailwind scale and existing tokens, no arbitrary values, no hex outside `styles/`.

## Context

The bench preview (rdc-ui-refresh/reference/preview/rdc-themes.js) proved every style works by overriding the app's existing semantic tokens under `html[data-style]` and setting `data-theme` to the style's mode. Found: StepList paints done states with `bg-primary` (success shows red in Watcher · Red); the timing legend uses hard-coded palette classes; Watcher · Red and Warmth have accent ≈ danger (gate R4).

## Boxes

- [ ] TH1 [writer] Themes as data. `specs/themes/*.json` (9 files) + schema, `gen-theme-css.mjs` writing `themes.generated.css` (vars per `html[data-style]` and `[data-swatch]` rules), `theme-effects.css` (static effects, reduced-motion safe), registered with check:ci-generated-artifacts. Control: deleting one spec changes the generated CSS and fails check:ci-generated-artifacts. Accept: `node scripts/gen/gen-theme-css.mjs && npm run check:ci-generated-artifacts` rc 0.
- [ ] TH2 [writer] Run-object domain layer. `--run-failed`, `--run-cancelled` added beside `--run-original/fork/partial` (light + dark); `run-markers.css` with `[data-run-kind]` shapes (solid, dashed + ⑂, hatched, ✕, dotted + struck). Control: a fixture with a fork row renders the dashed edge and ⑂ in a monochrome style. Accept: the run-markers vitest (to write) rc 0.
- [ ] TH3 [writer] State colours from state tokens. StepList done/failed/retrying/pending use `--success`/`--destructive`/`--warning`/`--muted-foreground`; duration bars one neutral token; the timing legend's hard-coded classes replaced by tokens (or removed with the bar, see PLAN-chat-simple CS2). Control: a StepList snapshot under `data-style="watcher-red"` shows no `bg-primary` on done items. Accept: `cd private/account/web && npx vitest run src/components/console` rc 0.
  Depends on: coordination with PLAN-run-animations.md#RA12 (same file).
- [ ] TH4 [writer] Theme preference + menu. `useThemePreference` (system | light | dark | style id; per-account with device fallback; applied before first paint), `ThemeSubmenu` (DropdownMenuSub like Language; radio items; swatches via `[data-swatch]`), the Light/Dark/System toggle group deleted from NavUser. Tests first: picking a style sets `data-style` and `data-theme`; System follows `prefers-color-scheme`; the menu is keyboard operable; item accessible names equal labels. Control: the old toggle group's test id is gone (`grep` prints nothing). Accept: vitest for NavUser/ThemeSubmenu rc 0.
  Depends on: TH1.
- [ ] TH5 [writer] i18n. English keys `theme.title/system/light/dark/auto/darkStyles/lightStyles` (style names are not keys), 12 locales per docs/i18n/CONVENTIONS.md. Accept: `npm run check:ci-i18n-completeness` rc 0.
  Depends on: TH4.
- [ ] TH6 [writer] Gate `check:ci-theme-contrast` (R1 text ≥ 4.5, R2 button text ≥ 4.5, R3 graphics ≥ 3, R4 primary vs destructive ΔE ≥ 20, R5 run colours pairwise ΔE ≥ 20 unless monochrome, R6 shape) with `--selftest` planted defects and the shrink-only baseline (watcher-red R4, warmth R4); header, lock entry, workflow step, gate contract. Control: each planted defect fails its rule; a stale baseline entry fails. Accept: `node scripts/gates/check-theme-contrast.mjs --selftest && node scripts/gates/check-theme-contrast.mjs && npm run check:ci-gate-contract` rc 0.
- [ ] TH7 [writer] Owner decision on the two R4 baselines (accent ≈ danger in Watcher · Red and Warmth): (a) keep accent, move danger hue + ✕ shape, or (b) neutral buttons, accent for highlights. Then shrink the baseline. Accept: baseline file has no entries.
  Depends on: TH6.

### Live proof
- [ ] TH-L1 [live] Branch account Worker on the eu bench; each of the 9 styles + System/Light/Dark applied to a chat with a run card; screenshots beside rdc-ui-refresh/reference/screenshots/themes. Accept: live-proof bench account-smoke.
  Depends on: TH1 to TH6.

## Risks
1. Flash of the wrong theme on load: apply the stored preference before first paint.
2. Effects (scanlines, glow) harming readability or motion-sensitive users: static only, off under reduced motion, contrast gate on base colours.
3. Overlap with RA12 on StepList.tsx: TH3 changes colour tokens only; order with RA12.
