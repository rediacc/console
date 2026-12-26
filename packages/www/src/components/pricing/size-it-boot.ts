/**
 * The first paint of the pricing page's "Size it" block and plan table. The block's script is a module: it runs once
 * the page is parsed and its files have arrived, seconds after the first paint on a slow phone, and everything that
 * decides the layout has to be settled before that, or the table jumps (it moved by 566 px at 390). So these functions
 * are written into the page as inline scripts. `sizeItBoot`, at the block's start, shows the block and says which view
 * and plan the page opens with; `tableBoot` and `groupBoot`, inside the table, take its columns from that as the table
 * is parsed. Without script nothing here runs and the table shows all five plans.
 *
 * Each must stand alone: the page prints its source (`bootScript`), so it may use nothing outside its own body but what
 * it is handed. `sizeItBoot` repeats the rules of size-it.ts sizeItStart, audienceFor and sizeItFit for that reason, and
 * size-it-boot.test.ts holds it to them for every kind of opening. Server only: the client scripts never import it.
 */
import { MAIN_COLUMNS } from './plan-table';
import { AUDIENCE_COLUMNS, pairFor, SIZE_IT_FIELDS, SIZE_IT_MAX, SIZE_KEY } from './size-it';

/** What the page opens with, on the block's `data-boot`. `audience` is null for All plans. */
export interface SizeItOpening {
  view: string;
  audience: string | null;
  plan: string;
  /** The two plans a phone compares. */
  pair: [string, string];
}

type Pairs = Record<string, [string, string]>;
const pairsIn = (columns: readonly string[]): Pairs =>
  Object.fromEntries(
    ['community', 'professional', 'business', 'enterprise'].map((plan) => [
      plan,
      pairFor(plan, columns),
    ])
  );

/** What `sizeItBoot` is handed beside the model: the names and figures it must not type itself. */
export interface BootConfig {
  fields: readonly string[];
  max: number;
  sizeKey: string;
  /** The plans one person may be on as an individual. */
  alone: readonly string[];
  pairs: Record<string, Pairs>;
}
export const BOOT_CONFIG: BootConfig = {
  fields: SIZE_IT_FIELDS,
  max: SIZE_IT_MAX,
  sizeKey: SIZE_KEY,
  alone: AUDIENCE_COLUMNS.you,
  pairs: {
    you: pairsIn(AUDIENCE_COLUMNS.you),
    teams: pairsIn(AUDIENCE_COLUMNS.teams),
    all: pairsIn(MAIN_COLUMNS),
  },
};

export function sizeItBoot(root: HTMLElement, config: BootConfig): void {
  type Counts = Record<string, number>;
  const model = JSON.parse(root.dataset.model ?? '{}');
  const read = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  /** A whole count, or 0 when the value is not one. */
  const whole = (value: unknown) => {
    const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    return Number.isFinite(n) && n >= 1 ? Math.min(config.max, Math.floor(n)) : 0;
  };
  const fillIn = (from: (field: string) => unknown) => {
    const counts: Counts = {};
    for (const field of config.fields) {
      counts[field] = whole(from(field)) || model.defaults.you[field];
    }
    return counts;
  };
  const viewOf = (name: string) => Object.keys(config.pairs).find((view) => view === name);
  const planOf = (counts: Counts) => {
    let plan = 'enterprise';
    let least = Number.POSITIVE_INFINITY;
    for (const offer of model.offers) {
      const licenses = Math.max(
        1,
        Math.ceil(counts.machines / offer.machinesPerLicense),
        Math.ceil(counts.apps / offer.appsPerLicense)
      );
      const holds = [
        offer.people === null || counts.people <= offer.people,
        counts.size <= offer.size,
        licenses <= offer.maxLicenses,
      ].every(Boolean);
      const cents = (model.prices[offer.plan]?.annualCents ?? 0) * licenses;
      if (holds && cents < least) {
        plan = offer.plan;
        least = cents;
      }
    }
    return plan;
  };
  const audienceOf = (counts: Counts) =>
    counts.people <= 1 && config.alone.includes(planOf(counts)) ? 'you' : 'teams';
  const remembered = () => {
    try {
      const stored = read(config.sizeKey);
      const size = stored === null ? null : JSON.parse(stored);
      const usable = whole(size?.machines) > 0 && whole(size?.people) > 0;
      return usable ? fillIn((field) => size[field]) : null;
    } catch {
      return null;
    }
  };

  const address = new URLSearchParams(location.search);
  const chosen = viewOf(location.hash.slice(1));
  const sized = config.fields.some((field) => whole(address.get(field)) > 0);
  const size = sized ? fillIn((field) => address.get(field)) : remembered();
  // A size in the address wins over a hash; a remembered one stays under the button the hash names.
  const viewAt = (own: Counts) =>
    sized && chosen !== 'all' ? audienceOf(own) : (chosen ?? audienceOf(own));
  const view = size ? viewAt(size) : chosen || 'you';
  const counts: Counts = size ?? model.defaults[view === 'teams' ? 'teams' : 'you'];
  const plan = planOf(counts);
  const audience = view === 'all' ? null : view;
  root.dataset.boot = JSON.stringify({ view, audience, plan, pair: config.pairs[view][plan] });
  // The typical team, until a slider moves (size-it.ts isExample).
  root.toggleAttribute('data-example', !size && audienceOf(counts) === 'teams');
  // The page carries Individuals' default state; any other waits, unseen in its place, for the script to write it.
  const first = model.defaults.you;
  const asWritten =
    view === 'you' && config.fields.every((field) => counts[field] === first[field]);
  root.toggleAttribute('data-pending', !asWritten);
  root.hidden = false;
}

/** At the table's opening tag: the audience and the phone's two plans of the opening view. */
export function tableBoot(table: HTMLElement): void {
  const boot = document.querySelector<HTMLElement>('[data-size-it]')?.dataset.boot;
  if (!boot) return;
  const { audience, pair } = JSON.parse(boot) as SizeItOpening;
  if (audience) table.dataset.audience = audience;
  table.dataset.a = pair[0];
  table.dataset.b = pair[1];
  // The lit column waits for the script, so Business is not lit for a moment first.
  table.dataset.booting = '';
}

/** At the end of the group headers' row: each spans the plans its audience shows, or is hidden. */
export function groupBoot(row: HTMLElement): void {
  const audience = row.closest<HTMLElement>('[data-pt]')?.dataset.audience;
  if (!audience) return;
  for (const group of row.querySelectorAll<HTMLTableCellElement>('[data-pt-group]')) {
    const span = Number(group.getAttribute(`data-span-${audience}`));
    group.hidden = span === 0;
    group.colSpan = Math.max(1, span);
  }
}

/** A function above as an inline script that runs on the element it stands in. */
export function bootScript(run: (element: HTMLElement) => void): string;
export function bootScript<C>(run: (element: HTMLElement, config: C) => void, config: C): string;
export function bootScript<C>(run: (element: HTMLElement, config: C) => void, config?: C): string {
  const handed = config === undefined ? '' : `,${JSON.stringify(config)}`;
  return `(${printed(run)})(document.currentScript.parentElement${handed})`;
}

/** The source of a function without its indents, which every visitor would download. No template string here spans lines. */
const printed = (run: { toString: () => string }) => run.toString().replace(/\n\s+/g, '\n');

/** A function above that several places of the page run: written once, before the first of them, and called by name there. */
export function sharedBoot(
  name: string,
  run: (element: HTMLElement) => void
): { define: string; call: string } {
  return {
    define: `window.${name}=${printed(run)}`,
    call: `${name}(document.currentScript.parentElement)`,
  };
}
