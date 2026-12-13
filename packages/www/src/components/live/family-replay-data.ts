/**
 * What a website replay of a run animation family needs, worked out on the server (Astro frontmatter) so the
 * island ships no fixture table, no zod and no catalog: the scenario to play, the strings its family reads, and
 * the fixture's events with invented names. Pure, so it is testable without a browser.
 *
 * The fixtures are SYNTHETIC (private/account/ui/src/run-animations/fixtures.ts): a replay is an illustration
 * of a run, never a recording or a measurement, and the page captions it that way.
 */
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';

/**
 * The families the website draws. Each has its component in replay-families.ts, and each one's loader ships in the
 * hero player's first JavaScript, so a family is listed only while a sample chat plays it (lifecycle and traffic, 5
 * KB, left on 2026-12-13 when no chat did; the sample chat tests fail on a chat whose family is not listed). The
 * vulnerability chat's answers that promote or switch to the fixed copy name traffic and draw no picture: adding it
 * back cost 432 B of that first JavaScript (check:ci-client-bundle-budget, 2026-12-13), more than its margin.
 */
export const REPLAY_FAMILIES = [
  'cow-clone',
  'backup-vault',
  'transfer',
  'health-check',
  'inspect',
  'destructive',
] as const;
export type ReplayFamily = (typeof REPLAY_FAMILIES)[number];

export function isReplayFamily(name: string | null): name is ReplayFamily {
  return name !== null && (REPLAY_FAMILIES as readonly string[]).includes(name);
}

/** The scenarios tried, in order, when the one asked for is missing: an ending that went well reads best. */
const SCENARIO_PREFERENCE = ['succeeded', 'default', 'active', 'progress', 'pending'] as const;

/**
 * The scenario to play: the one asked for when it has events, else the first preferred one that has, else the
 * first with events at all. Undefined when no scenario has events (a frame-only fixture).
 */
export function pickScenario(
  scenarios: readonly string[],
  wanted: string,
  hasEvents: (scenario: string) => boolean
): string | undefined {
  const order = [wanted, ...SCENARIO_PREFERENCE, ...scenarios];
  return order.find((s) => scenarios.includes(s) && hasEvents(s));
}

/**
 * A sample chat's `fixture` as a fixture file name: the chats note a `frames.ts` fixture in words
 * ("frames (frames.ts, no named JSON fixture)"), the file name is the first word.
 */
export function fixtureFileOf(note: string | null): string {
  if (note === null) return '';
  return note.trim().split(/\s+/)[0] ?? note;
}

/** The step names a stream plans or opens, in first-seen order. */
export function stepNamesOf(events: readonly WireEvent[]): string[] {
  const names: string[] = [];
  const add = (name: unknown) => {
    if (typeof name === 'string' && !names.includes(name)) names.push(name);
  };
  for (const event of events) {
    if (event.type === 'run_planned') for (const step of event.steps ?? []) add(step);
    else add(event.name);
  }
  return names;
}

/** `ssh_connect` as the console catalog key `stepLabelSshConnect` (the package's step-label.ts convention). */
export function stepLabelKey(name: string): string {
  const pascal = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `stepLabel${pascal}`;
}

/** The catalog labels of the given steps; a step without one is left out (the island humanizes its name). */
export function pickStepLabels(
  catalog: Readonly<Record<string, unknown>>,
  names: readonly string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of names) {
    const label = catalog[stepLabelKey(name)];
    if (typeof label === 'string') out[name] = label;
  }
  return out;
}

/** The catalog prefix of a family's own strings (`animations.cowClone.source`). */
function familyPrefix(family: ReplayFamily): string {
  const camel = family.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  return `animations.${camel}.`;
}

/** The host strings every family may read: result line, left-behind note, fallback caption. */
const SHARED_KEY =
  /^(runState(Succeeded|Failed|Cancelled)|runLeftBehind(Unchecked)?|runAnimation\w*)$/;

/**
 * The slice of the console catalog the given families read (their `animations.<family>.*` keys and the shared
 * host keys), never the whole namespace: the full console catalog is about 160 KB of island props.
 */
export function pickConsoleStrings(
  catalog: Readonly<Record<string, unknown>>,
  families: readonly ReplayFamily[]
): Record<string, unknown> {
  const prefixes = families.map(familyPrefix);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (SHARED_KEY.test(key) || prefixes.some((p) => key.startsWith(p))) out[key] = value;
  }
  const retry = (catalog.stepList as Record<string, unknown> | undefined)?.retryFromHere;
  if (typeof retry === 'string') out.stepList = { retryFromHere: retry };
  return out;
}

/** Invented `run_data` values by key. */
export interface RunData {
  readonly [key: string]: string | number;
}

/** One event with the invented value in place; undefined when it leaves (a fixture name, a hoisted name). */
function inventedEvent(event: WireEvent, data: RunData): WireEvent | undefined {
  if (event.type !== 'run_data') return event;
  const key = event.key;
  if (key !== undefined && key in data) {
    return typeof data[key] === 'string' ? undefined : { ...event, value: data[key] };
  }
  return typeof event.value === 'string' ? undefined : event;
}

/**
 * The events with the website's invented names: a `run_data` value whose key is in `data` takes that value, any
 * other text value is dropped (a fixture's names never reach the site), numbers stay. Invented names (text
 * values) are reported right after the plan, wherever the stream reported them, and so are keys the stream never
 * reports: the picture names its objects from the first frame and the labels never change mid-run (blind panel
 * round 0: "Source" and "Fork" turned into repo names halfway). An invented number keeps its place in the
 * stream, since a family may read it as an arrival (bytes sent).
 */
export function inventRunData(events: readonly WireEvent[], data: RunData = {}): WireEvent[] {
  const kept = new Set<string>();
  const out: WireEvent[] = [];
  for (const event of events) {
    const next = inventedEvent(event, data);
    if (next === undefined) continue;
    if (next !== event && next.key !== undefined) kept.add(next.key);
    out.push(next);
  }
  const early = Object.keys(data).filter((key) => !kept.has(key));
  if (early.length === 0) return out;
  const added: WireEvent[] = early.map((key) => ({ type: 'run_data', key, value: data[key] }));
  const plan = out.findIndex((e) => e.type === 'run_planned');
  out.splice(plan + 1, 0, ...added);
  return out;
}

/**
 * Milliseconds between two events so a replay of `count` events lasts about `totalMs`, inside the bounds: a
 * long stream speeds up, a short one never races.
 */
export function paceOf(count: number, totalMs: number, minMs: number, maxMs: number): number {
  if (count <= 1) return maxMs;
  return Math.round(Math.min(maxMs, Math.max(minMs, totalMs / (count - 1))));
}
