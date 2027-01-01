/**
 * Write intents: how a run on a slice changes the config without writing it (Design E4).
 *
 * An executor that ran a command on a slice holds no content key and cannot push. Every change the
 * command makes to its document becomes a list of leaf-level intents (`set` a leaf to a value,
 * `delete` a leaf), returned sealed to the session; the browser checks them against the slice it cut,
 * applies them to its own newest copy and pushes with compare-and-swap.
 *
 * WHAT A RUN MAY WRITE. An intent may touch a leaf of its slice, or create a leaf the document did
 * not hold when the slice was cut (`repo create` adds `/repositories/<new>`). An empty section leaf
 * (`/repositories` as `{}`) is structure, not data, and may be replaced by its first child or come
 * back when the last child goes. Any other leaf is out of reach, and the browser refuses the whole
 * set: a compromised executor cannot rewrite a machine or a credential the run never read.
 *
 * HOW IT IS SAVED. A result comes late: the newest copy is rarely the one the run read. So the client merges the change
 * into it, against the document the run made it on ({@link mergeWriteIntents}, late-result.ts), and never lays
 * a leaf of the run over a newer one.
 * A section that holds entries is no leaf, so an intent on the whole of it is refused, and so is a
 * child of a section that is one leaf (the archive, a token): either would replace what is there.
 *
 * THE ARCHIVE. `/deletedRepositories` is one leaf holding the credentials of every deleted
 * repository, so no slice of a delete carries it, and a run that wrote it whole would replace every
 * record it never saw. A delete therefore says `archive`: move this one tag of this family of its
 * slice into the archive. The client builds the record from its own newest copy (the tag's record,
 * its family's placement and its runtime under `/state/repos`) and drops that runtime, so the run
 * supplies no content, learns none it was not given, and can name no repository outside its slice.
 * A run that drops records from an archive its slice carries (an expiry, a restore) says `purge` for
 * each, by GUID and time of the delete, so a record another writer archived meanwhile stays.
 */

import { leafPointer, leafSegments } from '../config-crypto/leaf-keys.js';
import type { ArchivedRepository } from '../config-schema/schemas.js';
import { type AsideFields, archivedRecordOf, archiveKeyOf, asideFieldsOf } from './archive.js';
import { entriesInWords, mergeEntries } from './entries.js';
import { canonical, isPlainObject, LateResultRefusedError, objectOr } from './entry-view.js';
import { isEntryLeaf, mergeLeaf } from './late-result.js';
import { leafPointersOf } from './resolve.js';

/** Move one tag of a repository family into the archive. */
export interface ArchiveIntent {
  op: 'archive';
  /** The family's leaf, `/repositories/<name>`. */
  pointer: string;
  tag: string;
  /** The GUID the tag held in the run's document; a tag that holds another one now is not archived. */
  repositoryGuid: string;
  deletedAt: string;
  /** The machine keeps the disk; the one thing a run may add to the record. */
  aside?: AsideFields;
}

/** Drop one record of the archive; a record it no longer holds is no change. */
export interface PurgeIntent {
  op: 'purge';
  /** The archive's leaf. */
  pointer: '/deletedRepositories';
  repositoryGuid: string;
  deletedAt: string;
}

export type WriteIntent =
  | { op: 'set'; pointer: string; value: unknown }
  | { op: 'delete'; pointer: string }
  | ArchiveIntent
  | PurgeIntent;

type LeafIntent = Exclude<WriteIntent, ArchiveIntent | PurgeIntent>;

const ARCHIVE_SECTION = 'deletedRepositories';
const ARCHIVE_POINTER = '/deletedRepositories';
const REPOSITORIES_SECTION = 'repositories';
/** The leaf of every repository's runtime, `{ <name>: { <tag>: runtime } }`. */
const RUNTIME_POINTER = leafPointer('state', 'repos');

/** The intents of one run, bound to the config and the version its slice was cut from. */
export interface WriteIntents {
  /** 2: `base` is new. A client of 1 laid a run's leaves over newer ones, so the two do not take each other's. */
  v: 2;
  storeId: string;
  configId: string;
  teamId: string | null;
  /** The version the run made its change on. The client merges against that document. */
  baseVersion: number;
  /**
   * What the run had at that version. `read`: the settings as the store keeps them. `saved`: its own document, which its
   * last save made that version of. The store's copy of it holds what others wrote as well, and compared with that one the
   * run would seem to have removed all of it. So the client takes the document it saved itself, or refuses.
   */
  base: 'read' | 'saved';
  intents: WriteIntent[];
}

/** An intent set that reaches outside what its run may write. */
export class WriteIntentRefusedError extends Error {
  constructor(readonly pointer: string) {
    super(
      `The run tried to change "${pointer}", a part of the config that is not visible to it. The change was refused and nothing was saved.`
    );
    this.name = 'WriteIntentRefusedError';
  }
}

/** A pointer's section and child. Another spelling of a leaf's pointer is refused: it would not be found among the leaves. */
function segmentsOf(pointer: string): [string, string | undefined] {
  const segments = leafSegments(pointer);
  if (!segments || leafPointer(...segments) !== pointer) throw new WriteIntentRefusedError(pointer);
  return segments;
}

function valueAt(sections: Record<string, unknown>, pointer: string): unknown {
  const [section, child] = segmentsOf(pointer);
  const parent = sections[section];
  if (child === undefined) return parent;
  return isPlainObject(parent) ? parent[child] : undefined;
}

/** Sections without the empty-object ones: an empty section and an absent one mean the same document. */
function withoutEmptySections(sections: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(sections).filter(
      ([, value]) => !(isPlainObject(value) && Object.keys(value).length === 0)
    )
  );
}

/** The archive records of some sections. */
function archiveOf(sections: Record<string, unknown>): ArchivedRepository[] {
  const records = sections[ARCHIVE_SECTION];
  return Array.isArray(records) ? (records as ArchivedRepository[]) : [];
}

/** The tag records of a family leaf, or undefined when the document holds no such family. */
function familyTags(
  sections: Record<string, unknown>,
  pointer: string
): Record<string, unknown> | undefined {
  const family = valueAt(sections, pointer);
  return isPlainObject(family) && isPlainObject(family.tags) ? family.tags : undefined;
}

/**
 * The archive's change as `archive` and `purge` intents, or undefined when it is anything but tags of
 * `before` moved into it and records dropped from it: that change is the whole leaf's.
 */
function archiveIntents(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): (ArchiveIntent | PurgeIntent)[] | undefined {
  const was = new Map(archiveOf(before).map((record) => [archiveKeyOf(record), record]));
  const intents: (ArchiveIntent | PurgeIntent)[] = [];
  const kept = new Set<string>();
  for (const record of archiveOf(after)) {
    const known = was.get(archiveKeyOf(record));
    if (known) {
      if (canonical(known) !== canonical(record)) return undefined;
      kept.add(archiveKeyOf(record));
      continue;
    }
    const pointer = leafPointer(REPOSITORIES_SECTION, record.name);
    const live = familyTags(before, pointer)?.[record.tag];
    if (!isPlainObject(live) || live.repositoryGuid !== record.repositoryGuid) return undefined;
    const aside = asideFieldsOf(record);
    intents.push({
      op: 'archive',
      pointer,
      tag: record.tag,
      repositoryGuid: record.repositoryGuid,
      deletedAt: record.deletedAt,
      ...(aside && { aside }),
    });
  }
  const purges = [...was]
    .filter(([key]) => !kept.has(key))
    .map(
      ([, { repositoryGuid, deletedAt }]): PurgeIntent => ({
        op: 'purge',
        pointer: ARCHIVE_POINTER,
        repositoryGuid,
        deletedAt,
      })
    );
  return [...purges, ...intents];
}

/**
 * The leaf-level change from `before` to `after` (both wire sections). A repository moved to the
 * archive is one `archive` intent, and the rest is diffed from the document that move leaves; then
 * deletes, then sets. An
 * empty section appearing or vanishing is no change (a command's normalization adds `state: {}` or
 * drops `repositories: {}`), so it yields no intent.
 */
export function diffSections(
  beforeSections: Record<string, unknown>,
  afterSections: Record<string, unknown>
): WriteIntent[] {
  const archives = archiveIntents(beforeSections, afterSections);
  const moved = archives ? applyWriteIntents(beforeSections, archives) : beforeSections;
  const before = withoutEmptySections(moved);
  const after = withoutEmptySections(afterSections);
  if (archives) {
    delete before[ARCHIVE_SECTION];
    delete after[ARCHIVE_SECTION];
  }
  const was = new Set(leafPointersOf(before));
  const now = new Set(leafPointersOf(after));
  const deletes: WriteIntent[] = [...was]
    .filter((pointer) => !now.has(pointer))
    .map((pointer) => ({ op: 'delete', pointer }));
  const sets: WriteIntent[] = [];
  for (const pointer of now) {
    const value = valueAt(after, pointer);
    if (!was.has(pointer) || canonical(valueAt(before, pointer)) !== canonical(value)) {
      sets.push({ op: 'set', pointer, value });
    }
  }
  return [...(archives ?? []), ...deletes, ...sets];
}

const isEmptyObject = (value: unknown): boolean =>
  isPlainObject(value) && Object.keys(value).length === 0;

/**
 * Refuse intents that reach outside the run (see the header). `slice` is the set of pointers the
 * run was sealed with; `cut` the document's sections when the slice was cut.
 */
export function checkWriteIntents(
  intents: readonly WriteIntent[],
  slice: ReadonlySet<string>,
  cut: Record<string, unknown>
): void {
  const present = new Set(leafPointersOf(cut));
  for (const intent of intents) {
    if (!isAdmitted(intent, intents, slice, cut, present)) {
      throw new WriteIntentRefusedError(intent.pointer);
    }
  }
}

function isAdmitted(
  intent: WriteIntent,
  intents: readonly WriteIntent[],
  slice: ReadonlySet<string>,
  cut: Record<string, unknown>,
  present: ReadonlySet<string>
): boolean {
  if (intent.op === 'purge') return slice.has(ARCHIVE_POINTER);
  if (intent.op === 'archive') {
    return slice.has(intent.pointer) && segmentsOf(intent.pointer)[0] === REPOSITORIES_SECTION;
  }
  if (isOtherAiForm(intent, intents, cut) || coversOtherLeaves(intent, slice, cut)) return false;
  return slice.has(intent.pointer) || !present.has(intent.pointer) || isStructural(intent, cut);
}

const holdsEntries = (value: unknown): boolean => isPlainObject(value) && !isEmptyObject(value);

/**
 * Whether an intent names no leaf but reaches others: a whole section that holds entries (or a set
 * that brings a section with its entries, which a run writes one by one), or a child of a section
 * that is one leaf the slice does not carry. No such pointer is among the leaves of `cut`, so it
 * would pass as an addition.
 */
function coversOtherLeaves(
  intent: LeafIntent,
  slice: ReadonlySet<string>,
  cut: Record<string, unknown>
): boolean {
  const [section, child] = segmentsOf(intent.pointer);
  const held = cut[section];
  if (child === undefined) {
    return holdsEntries(held) || (intent.op === 'set' && holdsEntries(intent.value));
  }
  return held !== undefined && !isPlainObject(held) && !slice.has(leafPointer(section));
}

/**
 * Whether an intent names the AI providers by the other of their two stored forms (config-schema/payload.ts):
 * an executor of another build wrote it. The leaf it names is not in `cut` although its providers are, so it
 * would pass as an addition and could replace a provider the run never saw. Leaving no provider is no such case.
 */
function isOtherAiForm(
  intent: LeafIntent,
  intents: readonly WriteIntent[],
  cut: Record<string, unknown>
): boolean {
  const [section, child] = segmentsOf(intent.pointer);
  if (section === 'aiProviders') return holdsEntries(valueAt(cut, '/ai/providers'));
  if (section !== 'ai' || child !== 'providers' || !isPlainObject(cut.aiProviders)) return false;
  const removed = new Set(
    intents.flatMap((other) => (other.op === 'delete' ? [other.pointer] : []))
  );
  const allRemoved = Object.keys(cut.aiProviders).every((name) =>
    removed.has(leafPointer('aiProviders', name))
  );
  return !(allRemoved && intent.op === 'set' && isEmptyObject(intent.value));
}

/** Whether an intent only replaces, or removes, an empty section (see the header). */
function isStructural(intent: LeafIntent, cut: Record<string, unknown>): boolean {
  return (
    segmentsOf(intent.pointer)[1] === undefined &&
    isEmptyObject(valueAt(cut, intent.pointer)) &&
    (intent.op === 'delete' || isEmptyObject(intent.value))
  );
}

/** The settings after a run's change, and the apps whose notes were left out because they changed meanwhile. */
export interface MergedIntents {
  sections: Record<string, unknown>;
  leftOut: string[];
}

/** What a run wanted to note, in words, for the sentence of a refusal. */
function changeInWords(
  read: Record<string, unknown>,
  mine: Record<string, unknown>,
  intents: readonly WriteIntent[]
): string[] {
  const leaves = intents
    .map(({ pointer }) => segmentsOf(pointer))
    .filter(([section, child]) => section !== 'state' && !isEntryLeaf(section, child))
    .map((segments) => `"${leafPointer(...segments).slice(1)}" was changed`);
  return [...entriesInWords(read, mine), ...leaves];
}

/**
 * The newest settings with the change of a run merged in (entries.ts, late-result.ts); the inputs are not mutated. `read` is
 * the document the intents were made on ({@link settingsReadBy}), as the client itself has it and never as the run says it.
 * Throws {@link LateResultRefusedError} when the change cannot be merged; then nothing is to be saved.
 */
export function mergeWriteIntents(
  newest: Record<string, unknown>,
  intents: readonly WriteIntent[],
  read: Record<string, unknown>
): MergedIntents {
  const mine = applyWriteIntents(read, intents);
  const versions = { read, mine, newest };
  try {
    const { sections, leftOut } = mergeEntries(versions, 'refuse');
    for (const { pointer } of intents) {
      const [section, child] = segmentsOf(pointer);
      if (!isEntryLeaf(section, child)) mergeLeaf(versions, sections, section, child);
    }
    return { sections, leftOut };
  } catch (error) {
    if (!(error instanceof LateResultRefusedError)) throw error;
    const { subject, fields, sentence } = error;
    const wanted = changeInWords(read, mine, intents);
    throw new LateResultRefusedError(subject, fields, wanted, sentence);
  }
}

/** The outcome of a save, as every client answers it. */
type Saved = { ok: true; leftOut?: string[] } | { ok: false; message: string };

/**
 * The answer to a run that saves its change BEFORE it calls a machine. A note that was left out is one the machine would act
 * on all the same (a network ID that is another app's now), so the run hears that it is not saved, and stops. What was saved
 * beside it stays, and said again it changes nothing.
 */
export function beforeMachineCall<T extends Saved>(saved: T): T | { ok: false; message: string } {
  if (!saved.ok || !saved.leftOut) return saved;
  const names = saved.leftOut.map((name) => `"${name}"`).join(', ');
  return {
    ok: false,
    message: `${names} changed in the settings while this command ran, so what it noted there is not in them. Look at ${names}, and run the command again`,
  };
}

/** One version of the settings, as the client itself has it. */
export interface ReadSettings {
  version: number;
  sections: Record<string, unknown>;
}

/** What a client has of one run: the settings its slice was cut from, and what each of its saves left the run with. */
export interface RunSettings {
  cut?: ReadSettings;
  /** Every one, not the last alone: an answer that does not reach the run has it say a change again, made on an older save. */
  saves: ReadonlyMap<number, Record<string, unknown>>;
}

/**
 * The settings a run's intents were made on. After a save they are the run's own ones, and only this client has them: the
 * store's copy of that version holds what others wrote too. Before the first save they are a version of the store, which can
 * be newer than the one the slice was cut from, since a run opens the newest copy itself. Throws when they cannot be had:
 * then nothing can be compared or saved.
 */
export async function settingsReadBy(
  { baseVersion, base }: Pick<WriteIntents, 'baseVersion' | 'base'>,
  { cut, saves }: RunSettings,
  fetchVersion: (version: number) => Promise<Record<string, unknown>>
): Promise<ReadSettings> {
  const notCompared = (reason: string) =>
    new Error(
      `Version ${baseVersion} of the settings, which this command worked on, could not be opened to compare its change with the newest settings, so the change was not saved: ${reason}`
    );
  if (base === 'saved') {
    const own = saves.get(baseVersion);
    if (!own) throw notCompared('the page or command that saved it before is not open any more.');
    return { version: baseVersion, sections: own };
  }
  if (cut?.version === baseVersion) return cut;
  try {
    return { version: baseVersion, sections: await fetchVersion(baseVersion) };
  } catch (error) {
    throw notCompared((error as Error).message);
  }
}

/** The settings a run goes on with after its change was saved: its own document, without what others wrote. */
export function settingsAfterSave(
  read: ReadSettings,
  intents: readonly WriteIntent[]
): Record<string, unknown> {
  return applyWriteIntents(read.sections, intents);
}

/**
 * Apply intents to the sections they were made from: what a run ended with, given what it read. A newer document takes
 * them through {@link mergeWriteIntents} alone, so the package does not export this one.
 *
 * Purges first, then archives, then deletes; the input is not mutated. The archive is not bounded here: what the run dropped
 * from it is among the intents, and the merge bounds it once, last. An `archive` of
 * a tag that holds another GUID in these sections is refused, unless the archive already has the
 * named one; a tag they no longer hold was removed by another writer first, and is no change.
 */
export function applyWriteIntents(
  sections: Record<string, unknown>,
  intents: readonly WriteIntent[]
): Record<string, unknown> {
  const out: Record<string, unknown> = structuredClone(sections);
  const ordered = [
    ...intents.filter((intent) => intent.op === 'purge'),
    ...intents.filter((intent) => intent.op === 'archive'),
    ...intents.filter((intent) => intent.op === 'delete'),
    ...intents.filter((intent) => intent.op === 'set'),
  ];
  for (const intent of ordered) applyOne(out, intent);
  return out;
}

/**
 * Move one tag into the archive, in place, its record built from these sections, and drop its
 * runtime. A family's last tag takes the family along.
 */
function applyArchive(out: Record<string, unknown>, intent: ArchiveIntent): void {
  const { pointer, tag, repositoryGuid, deletedAt, aside } = intent;
  const [section, name] = segmentsOf(pointer);
  if (section !== REPOSITORIES_SECTION || name === undefined) {
    throw new WriteIntentRefusedError(pointer);
  }
  const archive = archiveOf(out);
  const tags = familyTags(out, pointer);
  const live = tags?.[tag];
  if (!tags || live === undefined) {
    takeRuntime(out, name, tag);
    return;
  }
  if (!isPlainObject(live) || live.repositoryGuid !== repositoryGuid) {
    // Archived before, and the tag was made again since: the record is there, and the new tag stays.
    if (archive.some((record) => record.repositoryGuid === repositoryGuid)) return;
    throw new WriteIntentRefusedError(pointer);
  }
  const family = valueAt(out, pointer) as Record<string, unknown>;
  const flat = {
    ...live,
    repositoryGuid,
    ...(family.placement ? { placement: family.placement as ArchivedRepository['placement'] } : {}),
    ...takeRuntime(out, name, tag),
  };
  const record = archivedRecordOf(flat, name, tag, deletedAt, { aside });
  putOrDelete(out, pointer, withoutKey(tags, tag), (rest) => ({ ...family, tags: rest }));
  out[ARCHIVE_SECTION] = [...archive, record];
}

/** Remove the runtime of one tag from these sections, in place, and answer it. */
function takeRuntime(
  out: Record<string, unknown>,
  name: string,
  tag: string
): Record<string, unknown> {
  const repos = valueAt(out, RUNTIME_POINTER);
  const tags = isPlainObject(repos) ? repos[name] : undefined;
  if (!isPlainObject(repos) || !isPlainObject(tags) || !(tag in tags)) return {};
  const runtime = tags[tag];
  const rest = withoutKey(tags, tag);
  const next =
    Object.keys(rest).length === 0 ? withoutKey(repos, name) : { ...repos, [name]: rest };
  putOrDelete(out, RUNTIME_POINTER, next);
  return isPlainObject(runtime) ? runtime : {};
}

const withoutKey = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));

/** Set a leaf to `children` (as `wrap` shapes it), or delete the leaf when none are left. */
function putOrDelete(
  out: Record<string, unknown>,
  pointer: string,
  children: Record<string, unknown>,
  wrap: (children: Record<string, unknown>) => unknown = (value) => value
): void {
  applyOne(
    out,
    Object.keys(children).length === 0
      ? { op: 'delete', pointer }
      : { op: 'set', pointer, value: wrap(children) }
  );
}

/**
 * Apply one intent in place. A child delete that empties its section removes the section. The sections may
 * be newer than the ones the intents were checked against: a section that has got entries since keeps them
 * when the intent is about the empty one, and any other intent that would replace them, or the one leaf a
 * section is, is refused.
 */
function applyOne(out: Record<string, unknown>, intent: WriteIntent): void {
  if (intent.op === 'archive') {
    applyArchive(out, intent);
    return;
  }
  if (intent.op === 'purge') {
    applyPurge(out, intent);
    return;
  }
  const [section, child] = segmentsOf(intent.pointer);
  if (child === undefined) applyToSection(out, section, intent);
  else applyToChild(out, section, child, intent);
}

/** Drop one archive record, in place. An archive left empty is removed. */
function applyPurge(out: Record<string, unknown>, intent: PurgeIntent): void {
  const gone = archiveKeyOf(intent);
  const kept = archiveOf(out).filter((record) => archiveKeyOf(record) !== gone);
  if (kept.length > 0) out[ARCHIVE_SECTION] = kept;
  else delete out[ARCHIVE_SECTION];
}

function applyToSection(out: Record<string, unknown>, section: string, intent: LeafIntent): void {
  if (holdsEntries(out[section])) {
    if (intent.op === 'delete' || isEmptyObject(intent.value)) return;
    throw new WriteIntentRefusedError(intent.pointer);
  }
  if (intent.op === 'delete') delete out[section];
  else out[section] = structuredClone(intent.value);
}

function applyToChild(
  out: Record<string, unknown>,
  section: string,
  child: string,
  intent: LeafIntent
): void {
  const current = out[section] ?? {};
  if (!isPlainObject(current)) throw new WriteIntentRefusedError(intent.pointer);
  const parent = { ...current };
  if (intent.op === 'set') {
    parent[child] = structuredClone(intent.value);
    out[section] = parent;
    return;
  }
  delete parent[child];
  if (Object.keys(parent).length === 0) delete out[section];
  else out[section] = parent;
}

/** Parse intents from JSON input, or throw naming what is wrong. */
export function parseWriteIntents(raw: unknown): WriteIntents {
  if (!isPlainObject(raw)) throw new Error('Write intents must be an object.');
  if (raw.v !== 2) {
    throw new Error(
      'This page or command and the executor are of two different versions, so the config change was not saved. Load the page again or update rdc, then look at the settings of what the command changed.'
    );
  }
  if (!Array.isArray(raw.intents)) throw new Error('Write intents must list their intents.');
  const intents = (raw.intents as unknown[]).map(parseIntent);
  return { v: 2, ...parseTarget(raw), ...parseBase(raw), intents };
}

function parseTarget(
  raw: Record<string, unknown>
): Pick<WriteIntents, 'storeId' | 'configId' | 'teamId'> {
  const { storeId, configId, teamId } = raw;
  const named = typeof storeId === 'string' && typeof configId === 'string';
  if (!named || (teamId !== null && typeof teamId !== 'string')) {
    throw new Error('Write intents must name their store, config and team (or null).');
  }
  return { storeId, configId, teamId };
}

function parseBase(raw: Record<string, unknown>): Pick<WriteIntents, 'baseVersion' | 'base'> {
  const { baseVersion, base } = raw;
  if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion)) {
    throw new Error('Write intents must name the version they were made on.');
  }
  if (base !== 'read' && base !== 'saved') {
    throw new Error('Write intents must say whether the run read that version or saved it.');
  }
  return { baseVersion, base };
}

function parseIntent(intent: unknown): WriteIntent {
  if (!isPlainObject(intent) || typeof intent.pointer !== 'string') {
    throw new Error('A write intent names a pointer.');
  }
  if (intent.op === 'delete') return { op: 'delete', pointer: intent.pointer };
  if (intent.op === 'set' && 'value' in intent) {
    return { op: 'set', pointer: intent.pointer, value: intent.value };
  }
  if (intent.op === 'archive') return parseArchive(intent.pointer, intent);
  if (intent.op === 'purge') return parsePurge(intent.pointer, intent);
  throw new Error('A write intent is a set with a value, a delete, an archive or a purge.');
}

function parsePurge(pointer: string, raw: Record<string, unknown>): PurgeIntent {
  const { repositoryGuid, deletedAt } = raw;
  if (pointer !== ARCHIVE_POINTER) throw new Error('A purge intent names the archive.');
  if (typeof repositoryGuid !== 'string' || typeof deletedAt !== 'string') {
    throw new Error('A purge intent names a repository GUID and the time of its delete.');
  }
  return { op: 'purge', pointer, repositoryGuid, deletedAt };
}

function parseArchive(pointer: string, raw: Record<string, unknown>): ArchiveIntent {
  const { tag, repositoryGuid, deletedAt } = raw;
  if (typeof tag !== 'string' || typeof repositoryGuid !== 'string') {
    throw new Error('An archive intent names a tag and its repository GUID.');
  }
  if (typeof deletedAt !== 'string' || Number.isNaN(Date.parse(deletedAt))) {
    throw new Error('An archive intent names the time of the delete.');
  }
  const aside = raw.aside === undefined ? undefined : parseAside(raw.aside);
  return { op: 'archive', pointer, tag, repositoryGuid, deletedAt, ...(aside && { aside }) };
}

function parseAside(raw: unknown): AsideFields {
  const { asideUntil, asideOn, asideIn, asideLeft } = objectOr(raw);
  const isTextOrNone = (value: unknown): value is string | undefined =>
    value === undefined || typeof value === 'string';
  const named = typeof asideOn === 'string';
  if (typeof asideUntil !== 'string' || Number.isNaN(Date.parse(asideUntil)) || !named) {
    throw new Error('A kept disk names its time and its machine.');
  }
  if (!isTextOrNone(asideIn) || !isTextOrNone(asideLeft)) {
    throw new Error('A kept disk names its place and what was left in words.');
  }
  return {
    asideUntil,
    asideOn,
    ...(asideIn === undefined ? {} : { asideIn }),
    ...(asideLeft === undefined ? {} : { asideLeft }),
  };
}
