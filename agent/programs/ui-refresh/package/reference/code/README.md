# Code samples

These sketches show the intended structure in the repo's conventions: React and TypeScript, shadcn/Radix wrappers from `components/ui/*`, `lucide-react` icons, Tailwind with tokens only, i18next and no `innerHTML`. They are **not drop-ins**. Import paths, component APIs (DataTable, StepList, the DropdownMenu and Popover wrappers, Tabs) and hooks must be adapted to the real code found in discovery (`docs/07-agent-workflow.md`).

| File | For |
|---|---|
| `theme/gen-theme-css.mjs` | Build step: `specs/themes/*.json` to `styles/themes.generated.css` (CSS variables per `html[data-style]`) |
| `theme/themes.ts` | Theme ids, labels and modes for the menu (generated or imported from the specs) |
| `theme/useThemePreference.ts` | One preference value: `system \| light \| dark \| <style id>`; applies `data-theme` and `data-style` |
| `theme/ThemeSubmenu.tsx` | The Theme submenu in the user menu (replaces the Light/Dark/System toggle group) |
| `css/run-markers.css` | Color + shape + label encoding for run objects (every theme) |
| `chat/RunCard.tsx` | Command row, the Result · Steps · Output tabs, Breakdown, Copy, the default tab by state |
| `chat/repo-status-columns.tsx` | Merged columns (Repo · State · Used) for `machine status --repositories` on DataTable |
| `chat/ChatSettingsMenu.tsx` | The single settings button with Profile › and Model › submenus |
| `chat/ApprovalChip.tsx` | "Auto-approve: N commands" chip with a revocable list |
| `chrome/ConfigChip.tsx` | `● v1321` org-config chip with its popover |
| `chrome/InstallAppMenuItem.tsx` | "Install app" in the user menu, driven by `beforeinstallprompt` |
| `i18n/en-keys.json` | New English keys (sentence case; theme names are not keys) |
