# App chrome

## Sidebar width: 288px
Measured on claude.ai at the same window width (1807 css px): its sidebar is **288px**. Rediacc's sidebar uses `--sidebar-width: 256px` on `[data-slot="sidebar-wrapper"]`. Change the **default** to 288px (`18rem`) and keep the user's resize ("Resize the sidebar") working. Only the default changes.

## A single down chevron
The workspace switcher (top-left, `button[aria-label="Open workspace menu"]`) and the user menu (bottom-left, `button[aria-label="Open user menu"]`) use `ChevronsUpDown`. Use `ChevronDown`: both open a menu, and the up-and-down icon reads as a sort control.

## "Install app" moves into the user menu
The PWA prompt (`sw/InstallPrompt.tsx`) shows a floating box with "Install app" and ✕ at the bottom right, above "Terminal". Remove the box. Add a user-menu item **"Install app"** (download icon) right above *Sign out*, rendered **only while the browser's install prompt is available** (`beforeinstallprompt` captured, not installed). Selecting it calls the stored prompt's `prompt()` inside the same user gesture. Keep the existing dismissal memory, so it doesn't come back after "don't show again" if that exists.

## Org config chip: `● v1321`
Today the top bar shows a lock icon with "Org config · v1321" (a status label) and a "Lock config" button with another lock icon. The button's tooltip reads "Locks after 30 minutes without activity in every open tab."
- Replace both with **one chip**: a dot and the version. A **filled** dot in `--success` means unlocked; a **hollow** dot means locked.
- The accessible name is "Org config v1321, unlocked".
- Clicking opens a small popover:
  ```
  Org config v1321
  Unlocked · locks after 30 minutes without activity in every open tab
  [ Lock now ]            (or [ Unlock config… ] when locked)
  ```
- Escape closes it and returns focus to the chip.
- **Not tested live.** The browser connection dropped right after this was written. The code sample is `reference/code/chrome/ConfigChip.tsx`.

## "Used in this session" panel: removed
Delete the right side panel ("Commands" counts, the "Runs" list and the timing bar per run) and its header toggle next to "View docs". Its one unique feature, opening the Step timings dialog, is now the card's **Breakdown** button. If long conversations need a run index later, put it in the conversation title menu (▾), not a panel.

## The user menu after all changes
```
muhammed@rediacc.com
⚙ Settings
? Help
──────────────
🎨 Theme      Light ›
文 Language English ›
──────────────
⤓ Install app          (only when installable)
↪ Sign out
```
