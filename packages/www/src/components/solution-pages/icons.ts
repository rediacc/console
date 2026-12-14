/**
 * SVG icon map for solution page sections.
 * Returns raw SVG markup strings for use in Astro components.
 *
 * Corner radii and emphasis strokes come from the visual kit (private/account/ui/src/visual-kit/tokens.ts); the
 * base stroke and the colour come from the stylesheet that places each icon (solution-pages.css), so the clone
 * arrow's icons paint with `currentColor` on the brand disc.
 */
import { RADIUS, STROKE } from '@rediacc/account-ui/visual-kit/tokens';

const ICONS: Record<string, string> = {
  // Stats icons
  clock:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  'trend-up': '<svg viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/></svg>',
  'check-circle':
    '<svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  'ticket-x': `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="${RADIUS.cell}"/><path d="M3 10h18"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="8" y1="14" x2="16" y2="14" stroke-width="${STROKE.mark}"/></svg>`,
  // `tag` and `users` were referenced by for-ceos before they existed here, so `stats[0]` ("$204/mo"), `stats[2]` ("0 per-seat fees") and `benefits.items[0]` ("Predictable costs") rendered an empty tinted square. resolveIcon returns '' for an unknown name, and an empty icon box looks deliberate rather than broken, which is why this survived: only a screenshot shows it.
  tag: '<svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
  users:
    '<svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>',

  // Step icons
  terminal:
    '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  copy: `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="${RADIUS.cell}"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`,
  code: '<svg viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',

  // Benefit icons
  zap: '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  layers: `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="${RADIUS.cell}"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>`,
  dollar:
    '<svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>',
  'person-plus':
    '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6m3-3h-6"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  refresh:
    '<svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 102.13-9.36L1 10"/></svg>',
  x: '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  'git-branch':
    '<svg viewBox="0 0 24 24"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 01-9 9"/></svg>',
  monitor: `<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="${RADIUS.cell}"/><path d="M8 21h8m-4-4v4"/></svg>`,
  download:
    '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  lock: `<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="${RADIUS.cell}"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>`,
  'eye-off':
    '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
  'arrow-right-circle':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 16 16 12 12 8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',

  // Clone arrow
  bolt: '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.15" stroke-linejoin="round"/></svg>',

  // Step/benefit icons
  package:
    '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',

  // Arrow variants (styled for clone-arrow circle context)
  'lock-arrow': `<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="${RADIUS.cell}" fill="currentColor" fill-opacity="0.15"/><path d="M7 11V7a5 5 0 0110 0v4" fill="none"/></svg>`,

  'refresh-arrow':
    '<svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.51 15a9 9 0 102.13-9.36L1 10" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  'arrow-right-circle-arrow':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor" fill-opacity="0.15"/><polyline points="12 16 16 12 12 8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><line x1="8" y1="12" x2="16" y2="12" stroke-linecap="round"/></svg>',

  // Additional icons
  flask:
    '<svg viewBox="0 0 24 24"><path d="M9 3h6"/><path d="M10 3v6.5l-5 8.5a2 2 0 001.7 3h10.6a2 2 0 001.7-3l-5-8.5V3"/></svg>',
  'copy-arrow': `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="${RADIUS.cell}" fill="currentColor" fill-opacity="0.15"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" fill="none"/></svg>`,
  'clipboard-check': `<svg viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="${RADIUS.cell}"/><polyline points="9 14 11.5 16.5 16 11"/></svg>`,
  sliders:
    '<svg viewBox="0 0 24 24"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  'shield-arrow':
    '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="currentColor" fill-opacity="0.15" stroke-linejoin="round"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>',
  'flask-arrow':
    '<svg viewBox="0 0 24 24"><path d="M9 3h6"/><path d="M10 3v6.5l-5 8.5a2 2 0 001.7 3h10.6a2 2 0 001.7-3l-5-8.5V3" fill="currentColor" fill-opacity="0.15"/></svg>',
  'check-arrow':
    '<svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 11-5.93-9.14" fill="currentColor" fill-opacity="0.15"/><polyline points="22 4 12 14.01 9 11.01" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  key: '<svg viewBox="0 0 24 24"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.78 7.78 5.5 5.5 0 017.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>',
  server: `<svg viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="8" rx="${RADIUS.cell}"/><rect x="2" y="14" width="20" height="8" rx="${RADIUS.cell}"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>`,
  'trending-down':
    '<svg viewBox="0 0 24 24"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>',
  'file-text':
    '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
  'arrow-right-circle-nav':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 16 16 12 12 8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
  'bolt-arrow':
    '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.15" stroke-linejoin="round"/></svg>',

  // CTA arrow
  'arrow-right': `<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10m0 0L9 4m4 4L9 12" stroke="currentColor" stroke-width="${STROKE.mark}" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  /* STAT-CALLOUT GLYPHS.
     Three shapes, because the 75 callout figures on these pages are three kinds of
     thing: an amount of money, a proportion, and everything else that is simply a
     measured quantity. The glyph is derived from the VALUE in SPProblem.astro rather
     than authored per callout, so it costs no i18n keys and cannot drift out of sync
     with a number that changes.

     There is deliberately no "duration" glyph even though 9 of the 75 are durations.
     Telling `24 days` from `0 US primaries` needs the unit word, and that word is
     localized -- `24 Tage`, `24 gün` -- so any rule that reads it is a rule that works
     in English and quietly misfiles the other twelve locales. Currency symbols, `%`,
     `12x` and `1/3` survive translation; unit nouns do not. */
  'stat-money':
    '<svg viewBox="0 0 24 24"><path d="M4 5.5a8 3 0 1 0 16 0a8 3 0 1 0-16 0z"/><path d="M4 5.5v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/><path d="M4 11.5v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/></svg>',
  'stat-share':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" opacity="0.35"/><path d="M12 3a9 9 0 018.49 12" class="sp-glyph-em"/></svg>',
  'stat-quantity':
    '<svg viewBox="0 0 24 24"><line x1="3" y1="21" x2="21" y2="21"/><line x1="8" y1="21" x2="8" y2="14"/><line x1="16" y1="21" x2="16" y2="4" class="sp-glyph-em"/></svg>',

  // Calculator header
  calculator: `<svg viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="${RADIUS.cell}"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="10" y2="10"/><line x1="12" y1="10" x2="14" y2="10"/><line x1="16" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="10" y2="14"/><line x1="12" y1="14" x2="14" y2="14"/><line x1="16" y1="14" x2="16" y2="14"/><line x1="8" y1="18" x2="16" y2="18"/></svg>`,
};

export function getIcon(name: string): string {
  return ICONS[name] ?? '';
}
