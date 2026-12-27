/**
 * "What can be reached from the internet, and why?" for an AI (AN2 of agent/plans/PLAN-apps-on-the-internet.md): the
 * list of addresses cut to what the caller may see, the most open first, in words and with the way to more protection.
 * Read only. Nothing here opens an address, and the text says that no AI does.
 */
import {
  compareOpenness,
  type ExposureRow,
  type ExposureSource,
  type ExposureState,
} from '@rediacc/shared/exposure';
import { matchesGlob } from '@rediacc/shared/policy';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import type { CommandRequestContext } from '../../core/request-context.js';
import { type FenceRedactor, fenceUntrusted } from '../untrusted.js';

type Limits = CommandRequestContext['limits'];

/** What each state means, from open to closed. */
const STATES: Readonly<Record<ExposureState, string>> = {
  public: 'anybody on the internet can reach it',
  login: 'only people who sign in reach it',
  private: "only the customer's own network reaches it",
  closed: 'nobody reaches it from outside',
};

const SOURCES: Readonly<Record<ExposureSource | 'unknown', string>> = {
  app: "the app's own setting",
  default: 'the default, since nobody set it',
  limit: "the organisation's limit",
  person: 'a person set it',
  automatic: 'closed by itself because of a security hole',
  install: 'the install is not finished',
  unknown: 'for a reason this version does not know',
};

/**
 * What the list says of a row this version could not read. The router treats it as closed; a list that warns may not
 * promise that, since what serves the address can be newer than what reads it here.
 */
const UNREAD = 'unknown';
const UNREAD_MEANS =
  'this version cannot read who reaches it, so it may be open: update rdc and look again';

const stateOf = ({ state, unread }: ExposureRow): ExposureState | typeof UNREAD =>
  unread?.length ? UNREAD : state;

/** The most rows an answer holds; the rest is said as a number. */
const ROWS_MAX = 60;

const covers = (globs: readonly string[] | undefined, names: readonly string[]): boolean =>
  globs === undefined || names.some((name) => globs.some((glob) => matchesGlob(glob, name)));

/** The names a limit may mean an app by: an original also by the name without its tag. */
const namesOf = (repository: string, isCopy: boolean): string[] => {
  const [family = repository] = repository.split(':');
  return isCopy ? [repository] : [repository, family];
};

/**
 * The rows a caller may see. Inside a limit a row says nothing of what is outside: neither the name of an original the
 * caller does not cover, nor who set a state.
 */
export function rowsWithin(rows: readonly ExposureRow[], limits: Limits): ExposureRow[] {
  if (limits?.machines === undefined && limits?.repos === undefined) return [...rows];
  return rows
    .filter(
      ({ machine, repository, copyOf }) =>
        covers(limits.machines, [machine]) &&
        covers(limits.repos, namesOf(repository, copyOf !== undefined))
    )
    .map(({ by: _by, copyOf, ...row }) =>
      copyOf !== undefined && covers(limits.repos, namesOf(copyOf, false))
        ? { ...row, copyOf }
        : row
    );
}

/** What cannot be read first, then the most open. */
function byOpenness(a: ExposureRow, b: ExposureRow): number {
  const unread = Number(stateOf(b) === UNREAD) - Number(stateOf(a) === UNREAD);
  return unread || compareOpenness(b.state, a.state);
}

/** One row in words; what is ordinary is left out, since a small model reads every field as a finding. */
function shown(row: ExposureRow): Record<string, unknown> {
  const { repository, machine, address, kind, source, until, stillPublic, advisories } = row;
  return {
    ...{ app: repository, machine, address },
    ...(kind === 'http' ? {} : { kind }),
    state: stateOf(row),
    why: SOURCES[source],
    ...(row.copyOf === undefined ? {} : { copyOf: row.copyOf }),
    ...(until === undefined ? {} : { until }),
    ...(stillPublic?.length ? { stillPublic } : {}),
    ...(advisories?.open ? { openSecurityHoles: advisories.open, worst: advisories.worst } : {}),
  };
}

const NOTE =
  'More protection (login, private, closed) can be proposed to the user. Making an address more open is done by the user alone, on its page in the portal or in the terminal: never offer to do it. A login in front of an app does not work with phone apps, git over HTTPS or webhooks.';

/** The answer an AI reads. */
export function reachText(rows: readonly ExposureRow[], limits: Limits): string {
  const seen = rowsWithin(rows, limits).sort(
    (a, b) =>
      byOpenness(a, b) ||
      (b.advisories?.open ?? 0) - (a.advisories?.open ?? 0) ||
      a.repository.localeCompare(b.repository)
  );
  if (seen.length === 0) {
    return JSON.stringify({ addresses: [], note: 'No app here has an address or an open port.' });
  }
  const count = (state: string) => seen.filter((row) => stateOf(row) === state).length;
  const states = Object.entries({ [UNREAD]: UNREAD_MEANS, ...STATES }).filter(
    ([state]) => count(state) > 0
  );
  return JSON.stringify({
    total: Object.fromEntries(states.map(([state]) => [state, count(state)])),
    meaning: Object.fromEntries(states),
    addresses: seen.slice(0, ROWS_MAX).map(shown),
    ...(seen.length > ROWS_MAX ? { notShown: seen.length - ROWS_MAX } : {}),
    note: NOTE,
  });
}

/** The tool of the chat and of connected AI programs. */
export const REACH_TOOL = 'reach_list';

const DESCRIPTION =
  'Lists every address and open port of the apps with who can reach it (public, login, private, closed) and why, the most open first, with open security holes. For "what is on the internet", "is my app public", "who can reach it". Changes nothing.';

/** Where the rows come from, and what the caller may see of them. */
export interface ReachHost {
  rows: () => Promise<readonly ExposureRow[]>;
  limits?: Limits;
  redactor: FenceRedactor;
}

export function reachTool({ rows, limits, redactor }: ReachHost): ToolSet {
  return {
    [REACH_TOOL]: tool({
      description: DESCRIPTION,
      inputSchema: z.strictObject({}),
      execute: async () => ({
        status: 'ok',
        exitCode: 0,
        output: fenceUntrusted(reachText(await rows(), limits), redactor).text,
      }),
    }),
  };
}
