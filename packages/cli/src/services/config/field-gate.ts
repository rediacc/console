/**
 * The gate of `rdc config field set|unset|rotate`, and of the commands that replace a config whole for an agent.
 *
 * An edit is judged by what it changes, not by the pointer it names: the config before and after is compared, and
 * every registered value that differs goes through the mutation gate. A pointer above such a value (a whole
 * repository, `/resources`, or the empty pointer) is therefore no way around `--current`, and neither is one below a
 * value that is registered whole, such as `/access`.
 */

import { leafSegments } from '@rediacc/shared/config-crypto';
import {
  canonicalJson,
  getByPointer,
  metaForPointer,
  PERSON_ONLY_POINTERS,
  PERSON_ONLY_TEMPLATES,
  type RdcConfig,
  walkSensitive,
} from '@rediacc/shared/config-schema';
import { diffSections, wireSections } from '@rediacc/shared/config-slices';
import { t } from '../../i18n/index.js';
import { digestForPointer } from '../../schema/fingerprint.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { personOnlyValue } from '../../utils/person-only.js';
import { evaluateMutations, type MutationEntry } from '../core/mutation-gate.js';
import { currentRequestConfig, currentRequestContext } from '../core/request-context.js';
import { assertLineageByPerson } from './lineage-by-person.js';

/** What the caller brings for the values the edit replaces. */
export interface FieldProof {
  /** The value of `--current`: what stands at the pointer now. For a pointer above several values, all of them. */
  current?: { value: unknown };
  /** `config field rotate`: a person at a terminal replaces a value without knowing it. */
  rotate?: boolean;
  /** With `rotate`: the new value was read from stdin, so stdin need not be the terminal of the person. */
  valueFromStdin?: boolean;
}

const notFound = (pointer: string) =>
  new ValidationError(t('errors.config.pointerNotFound', { pointer }));

/** The member names of a pointer. `__proto__` is refused: writing it would reach every object of the process. */
function segmentsOf(pointer: string): string[] {
  if (!pointer.startsWith('/')) throw notFound(pointer);
  const segments = pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (segments.includes('__proto__')) throw notFound(pointer);
  return segments;
}

/** A copy of `config` with `value` at `pointer`; undefined removes what is there. Missing parents are created. */
export function withValueAt(config: RdcConfig, pointer: string, value: unknown): RdcConfig {
  if (pointer === '') return value as RdcConfig;
  const segments = segmentsOf(pointer);
  const last = segments.pop()!;
  const clone = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
  let cursor = clone;
  for (const segment of segments) {
    // Own members only: `constructor` is a name like any other, never the inherited function.
    const child = (Object.hasOwn(cursor, segment) ? cursor[segment] : undefined) ?? {};
    if (typeof child !== 'object') throw notFound(pointer);
    cursor[segment] = child;
    cursor = child as Record<string, unknown>;
  }
  if (value === undefined) delete cursor[last];
  else cursor[last] = value;
  return clone as RdcConfig;
}

/** Every registered value that differs, and the one the pointer names whether it differs or not. */
function changedValues(before: RdcConfig, after: RdcConfig, pointer: string): MutationEntry[] {
  const was = new Map([...walkSensitive(before)].map((leaf) => [leaf.pointer, leaf.value]));
  const now = new Map([...walkSensitive(after)].map((leaf) => [leaf.pointer, leaf.value]));
  const pointers = new Set([...was.keys(), ...now.keys()]);
  const named = metaForPointer(pointer) !== undefined;
  if (named) pointers.add(pointer);
  return [...pointers]
    .map((leaf) => ({ pointer: leaf, previousValue: was.get(leaf), newValue: now.get(leaf) }))
    .filter(
      (leaf) =>
        (named && leaf.pointer === pointer) ||
        canonicalJson(leaf.previousValue) !== canonicalJson(leaf.newValue)
    );
}

/**
 * What the caller has shown to know, by value. `--current` states the old content at the pointer, so it is put there
 * and each value is read back from the result: a parent proves what lies below it, and a member of a value that is
 * registered whole proves that value.
 */
function knowledgeOf(
  config: RdcConfig,
  pointer: string,
  entries: readonly MutationEntry[],
  proof: FieldProof
): Record<string, string> {
  const knowledge: Record<string, string> = {};
  // Where nothing stood there is nothing to know. An agent has to say so with --current all the same.
  const nothingThere = getByPointer(config, pointer) === undefined && !isAgentEnvironment();
  if (!nothingThere && proof.current === undefined) return knowledge;
  const claimed = nothingThere
    ? config
    : withValueAt(config, pointer, proof.current?.value ?? null);
  for (const entry of entries) {
    const digest = digestForPointer(claimed, entry.pointer);
    if (digest !== undefined) knowledge[entry.pointer] = digest;
    else if (entry.previousValue === undefined) knowledge[entry.pointer] = 'absent';
  }
  return knowledge;
}

/** The rule for a value that exists once per entry (PERSON_ONLY_TEMPLATES), or undefined. */
function entryRule(pointer: string): 'any' | 'once-set' | undefined {
  const segments = pointer.split('/');
  for (const [template, rule] of PERSON_ONLY_TEMPLATES) {
    const wanted = template.split('/');
    const matches = wanted.every((part, i) => part === '*' || part === segments[i]);
    if (matches && wanted.length === segments.length) return rule;
  }
  return undefined;
}

/** Refuse an agent and a served request a change to what only a person may change. */
function assertPersonOnly(
  before: RdcConfig,
  after: RdcConfig,
  except: readonly string[] = []
): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  const changed: string[] = PERSON_ONLY_POINTERS.filter(
    (pointer) =>
      !except.includes(pointer) &&
      canonicalJson(getByPointer(before, pointer)) !== canonicalJson(getByPointer(after, pointer))
  );
  for (const { pointer, previousValue } of changedValues(before, after, '')) {
    const rule = entryRule(pointer);
    if (rule === 'any' || (rule === 'once-set' && previousValue !== undefined))
      changed.push(pointer);
  }
  if (changed.length === 0) return;
  throw personOnlyValue(t('errors.agent.fieldByPerson', { pointers: changed.join(', ') }));
}

/**
 * Refuse an agent and a served request an edit of how long a strategy keeps backups. The rule deletes the others, and the
 * next schedule or run of a person would carry it out. So an old version of the config, or another one, brings none either. `backup strategy set --retention` judges an agent for each history.
 */
function assertRetentionByCommand(before: RdcConfig, after: RdcConfig): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  const changed = changedValues(before, after, '').find(({ pointer }) => {
    const [, , section, , field] = pointer.split('/');
    return section === 'backupStrategies' && field === 'retention';
  });
  if (!changed) return;
  const name = changed.pointer.split('/')[3];
  throw new ValidationError(
    `How long backups are kept is not changed as a value of the config: the rule deletes the others. Nothing was changed. The command for it: rdc backup strategy set ${name} --retention <rule>`
  );
}

/**
 * Refuse a sliced run an edit of a part that its slice does not carry. What was left out of a slice looks as if it were
 * not there, so the comparison of the two documents would take a replacement for an addition.
 */
function assertVisible(before: RdcConfig, after: RdcConfig): void {
  const carried = currentRequestConfig()?.writeback?.pointers;
  if (!carried) return;
  const hidden = diffSections(wireSections(before), wireSections(after))
    .map((intent) => intent.pointer)
    .filter((leaf) => !carried.has(leaf))
    // An empty section says nothing about its entries (write-intents.ts), so its coming and going is no edit.
    .filter((leaf) => !isEmptySection(before, leaf) && !isEmptySection(after, leaf));
  if (hidden.length === 0) return;
  throw new ValidationError(t('errors.agent.notVisible', { pointers: hidden.join(', ') }));
}

function isEmptySection(config: RdcConfig, leaf: string): boolean {
  const [section, child] = leafSegments(leaf) ?? [];
  const value = section === undefined ? undefined : wireSections(config)[section];
  return child === undefined && typeof value === 'object' && JSON.stringify(value) === '{}';
}

/**
 * Judge one edit. Returns the config as it would be, and throws when the edit is not allowed; a refusal names the
 * values by their pointers and never shows one.
 */
export function gateFieldEdit(
  config: RdcConfig,
  pointer: string,
  newValue: unknown,
  proof: FieldProof
): RdcConfig {
  const edited = withValueAt(config, pointer, newValue);
  assertVisible(config, edited);
  assertPersonOnly(config, edited);
  assertRetentionByCommand(config, edited);
  assertLineageByPerson(config, edited, pointer);
  const entries = changedValues(config, edited, pointer);
  evaluateMutations(entries, {
    previousConfig: config,
    knowledge: knowledgeOf(config, pointer, entries, proof),
    ...(proof.rotate && { rotateAcknowledged: new Set(entries.map((entry) => entry.pointer)) }),
    ...(proof.valueFromStdin && { valueFromStdin: true }),
  });
  return edited;
}

/** The login of this device: a login and `config init --server` write it, under a rule of their own. */
const LOGIN_POINTERS = ['/account/accountServer', '/account/e2ePublicKey'] as const;

/**
 * Refuse an agent a new config that differs in what only a person may change. For `config init` on a config in use,
 * which judges its `--server` by assertAgentKeepsServer (services/account/server-change-guard.ts).
 */
export function assertAgentKeepsLimits(before: RdcConfig, after: RdcConfig): RdcConfig {
  assertPersonOnly(before, after, LOGIN_POINTERS);
  return after;
}

/**
 * Refuse an agent a new config that `config field set` would not let it write: `vault restore` puts an old version back
 * and `config import-machine` takes records from another config. Neither asks for `--current`, so a sensitive value may
 * be added by an import (`adds`), never replaced or removed.
 */
export function assertAgentMayReplace(
  before: RdcConfig,
  after: RdcConfig,
  { adds = false }: { adds?: boolean } = {}
): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  // The counters of the document change with every version of it and are nobody's choice.
  const { schemaVersion, version } = before;
  assertPersonOnly(before, { ...after, schemaVersion, version });
  // A value may be added by an import, but not the word that a repository is a fork, under whichever name.
  assertLineageByPerson(before, after, '/resources/repositories');
  assertRetentionByCommand(before, after);
  const refused = changedValues(before, after, '')
    .filter((entry) => metaForPointer(entry.pointer)?.kind !== 'public')
    .filter((entry) => !adds || entry.previousValue !== undefined)
    .map((entry) => entry.pointer);
  if (refused.length === 0) return;
  throw personOnlyValue(t('errors.agent.configReplace', { pointers: refused.join(', ') }));
}

/** The backup of a config can hold an older policy, and the config it replaces can be too damaged to compare. */
export function assertPersonRecovers(): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  throw personOnlyValue(t('errors.agent.configRecover'));
}

/** `provider add --source` names code that a later cluster run executes, so a person names it. */
export function assertPersonNamesSource(source: string | undefined, name: string): void {
  if (source === undefined || (!isAgentEnvironment() && !currentRequestContext())) return;
  const pointers = `/resources/cloudProviders/${name}/source`;
  throw personOnlyValue(t('errors.agent.fieldByPerson', { pointers }));
}

/**
 * How a config is sealed is for a person: without the seal its secrets lie in plain text, and with a master password that
 * the person does not know the config is lost to them.
 */
export function assertPersonSeals(): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  throw personOnlyValue(t('errors.agent.fieldByPerson', { pointers: '/encryption' }));
}

/** A preview is another account server and another program in one switch. */
export function assertPersonSwitchesPreview(): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  throw personOnlyValue(t('errors.agent.fieldByPerson', { pointers: '/preview' }));
}

/** A config that is attached to a store loses its own policy: from then on the store's record governs it. */
export function assertAgentKeepsPolicy(local: RdcConfig): void {
  if (local.policy === undefined || (!isAgentEnvironment() && !currentRequestContext())) return;
  throw personOnlyValue(t('errors.agent.fieldByPerson', { pointers: '/policy' }));
}
