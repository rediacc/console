// Sketch: the list the Theme menu renders. Generate it from specs/themes/*.json (or import the JSON),
// so adding a style is data only. Labels are names, not i18n keys (decision T8).
export type BaseTheme = 'system' | 'light' | 'dark';
export type StyleId =
  | 'watcher' | 'watcher-red' | 'phosphor' | 'phosphor-amber' | 'grid' | 'macrodata' | 'haze'
  | 'skytower' | 'warmth';
export type ThemePreference = BaseTheme | StyleId;

export interface StyleMeta {
  id: StyleId;
  label: string;          // shown as is in every locale
  mode: 'light' | 'dark'; // the base mode the style runs in
  swatch: [string, string]; // [background, accent], only for the menu swatch (from the spec)
}

import watcher from '../../specs/themes/watcher.json';
import watcherRed from '../../specs/themes/watcher-red.json';
import phosphor from '../../specs/themes/phosphor.json';
import phosphorAmber from '../../specs/themes/phosphor-amber.json';
import grid from '../../specs/themes/grid.json';
import macrodata from '../../specs/themes/macrodata.json';
import haze from '../../specs/themes/haze.json';
import skytower from '../../specs/themes/skytower.json';
import warmth from '../../specs/themes/warmth.json';

type Spec = typeof watcher;
const meta = (s: Spec): StyleMeta => ({
  id: s.id as StyleId, label: s.label, mode: s.mode as 'light' | 'dark',
  swatch: [s.palette.background, s.palette.primary],
});

export const STYLES: readonly StyleMeta[] = [watcher, watcherRed, phosphor, phosphorAmber, grid, macrodata, haze, skytower, warmth].map(meta);
export const DARK_STYLES = STYLES.filter((s) => s.mode === 'dark');
export const LIGHT_STYLES = STYLES.filter((s) => s.mode === 'light');
export const isStyle = (v: string): v is StyleId => STYLES.some((s) => s.id === v);
