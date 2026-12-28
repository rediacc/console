/** What the config alone says of a step of a list: a name in use, an app that is on that machine already, no domain there. */
import type { AiChangeList } from '@rediacc/shared/ai/change-list';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { machineOfPlacement, type RdcConfig } from '@rediacc/shared/config-schema';
import { appOf, forkNameOf } from './planned-config.js';

type Blocked = AiChangeList['blocked'][number];

const homeOf = ({ resources }: RdcConfig, app: ReturnType<typeof appOf>): string | undefined =>
  (app && machineOfPlacement(app.record.placement, resources?.datastores ?? {}).machine) ??
  undefined;

const taken = (command: number, name: string, machine: string | undefined): Blocked => ({
  ...{ command, kind: 'taken' as const, name },
  ...(machine === undefined ? {} : { machine }),
});

/** A fork whose name is in use, or one for the machine where its app is already. */
function forkProblem(config: RdcConfig, command: AiApprovalCommand, index: number): Blocked | null {
  const { ref } = command.positionals;
  const { to } = command.params;
  const source = appOf(config, ref);
  if (typeof to === 'string' && source && homeOf(config, source) === to) {
    return { command: index, kind: 'here', name: String(ref), machine: to };
  }
  const made = forkNameOf(command);
  const other = made && appOf(config, `${made.family}:${made.tag}`);
  return other ? taken(index, `${made.family}:${made.tag}`, homeOf(config, other)) : null;
}

/** A name that the step would make and that is in use, or a machine where the app is already. */
export function nameProblem(
  config: RdcConfig,
  command: AiApprovalCommand,
  index: number
): Blocked | null {
  if (command.pathKey === 'repo fork') return forkProblem(config, command, index);
  const { name } = command.positionals;
  if (typeof name !== 'string') return null;
  if (command.pathKey === 'repo create') {
    const other = appOf(config, name);
    return other ? taken(index, name, homeOf(config, other)) : null;
  }
  const makesMachine = command.pathKey === 'machine add' || command.pathKey === 'machine provision';
  const isKnown = Object.hasOwn(config.resources?.machines ?? {}, name);
  return makesMachine && isKnown ? taken(index, name, undefined) : null;
}

/** The machine on which a step starts an app, where that has no domain: the app gets no address there. */
export function domainNote(
  config: RdcConfig,
  { pathKey, params, positionals }: AiApprovalCommand,
  command: number
): AiChangeList['notes'] {
  const starts = pathKey === 'repo up' || (pathKey === 'repo fork' && params.up === true);
  if (!starts) return [];
  const machine =
    typeof params.to === 'string' ? params.to : homeOf(config, appOf(config, positionals.ref));
  if (!machine) return [];
  const known = config.resources?.machines?.[machine];
  return known && !known.infra?.baseDomain ? [{ command, kind: 'no-domain', machine }] : [];
}
