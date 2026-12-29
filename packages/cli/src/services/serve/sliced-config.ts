/**
 * A command run on a config slice (PLAN-config-unlock-security Design E4, box E12).
 *
 * An interactive client seals the slice of one run beside the command (shared
 * config-crypto/run-slice.ts): the leaf keys of the leaves the command reads, the policy keys of
 * its config's records, the version they were cut from and an expiry. The executor:
 *
 *   1. refuses a slice past its expiry, or one cut for another config than the session's grant
 *      names, before any request;
 *   2. pulls the blob with its own config token (the chain minted under the session's recorded
 *      grant) and opens exactly the slice's leaves, never the CEK or the content key;
 *   3. reads the effective policy from the records with the slice's policy keys, so a member cannot
 *      hand it a wider policy than the one the owners sealed;
 *   4. serves the run a document holding only those leaves, whose writes stay in this process: each
 *      `write` applies to the run's document, and the run's net change leaves as write intents
 *      (shared config-slices/write-intents.ts) on the result line, for the browser to check, apply to
 *      its own newest copy and push with compare-and-swap.
 *
 * Nothing here pushes: an executor holding a slice has no key that could seal a push.
 */

import {
  assertRunSliceLive,
  type ConfigBinding,
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  importRunSlicePolicyKey,
  type RunSlice,
  runSlicePointers,
  selectiveDecryptSlice,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { diffSections, type WriteIntents, wireSections } from '@rediacc/shared/config-slices';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import {
  bindEffectivePolicy,
  loadEffectivePolicy,
  type PolicyHighWater,
  type PolicyPointer,
  parsePolicyRecordField,
  policyPointerKey,
} from '../config/policy-record.js';
import { bindConfigWriteback, type ConfigWriteback } from '../core/request-context.js';
import type { ChainOperation, ConfigChain } from './config-writeback.js';
import { ConfigStoreError, SessionError } from './sessions.js';

/** The config a session's commands run against, as the store addresses it. */
export interface SlicedTarget {
  storeId: string;
  configId: string;
  teamId: string | null;
}

/** A slice the executor will not run on: expired, or cut for another config. */
export class SliceRefusedError extends SessionError {
  constructor(message: string) {
    super(message);
    this.name = 'SliceRefusedError';
  }
}

/** The recorder of each sliced run's document, keyed by every document it hands out. */
const recorders = new WeakMap<RdcConfig, SliceIntentRecorder>();

/** The write-intent recorder of a document a sliced run was served, if it was one. */
export function sliceRecorderOf(config: RdcConfig): SliceIntentRecorder | undefined {
  return recorders.get(config);
}

/** The org's shared config slice a team config's run was handed beside it (an AI turn's profiles). */
const sharedConfigs = new WeakMap<RdcConfig, RdcConfig>();

/** Hand a sliced run the slice of the org's shared config beside its own. */
export function attachSharedConfig(config: RdcConfig, shared: RdcConfig): void {
  sharedConfigs.set(config, shared);
}

/** The shared config slice a sliced run was handed, if any. */
export function sharedConfigOf(config: RdcConfig): RdcConfig | undefined {
  return sharedConfigs.get(config);
}

/**
 * The newest document of a run: a sliced run's current document (a chat turn hands its first
 * document to every tool call, and a fork one call registered must be in the next call's view),
 * else `config` itself (a daemon's enrolled file, an agent grant's document).
 */
export function currentRunConfig(config: RdcConfig): RdcConfig {
  return recorders.get(config)?.config ?? config;
}

/** A run that reached a resource its slice does not carry: refused naming the pointers (400, coded). */
export class SliceMissingLeafError extends Error {
  readonly code = 'EXEC_SLICE_MISSING_LEAF';

  constructor(
    readonly pathKey: string,
    readonly pointers: readonly string[]
  ) {
    super(
      `The config slice of "rdc ${pathKey}" does not carry ${pointers.join(', ')}, which the command reads. Nothing ran; load the page again and unlock the config, or update rdc, and run it again. A page that was open before an update asks for too little.`
    );
    this.name = 'SliceMissingLeafError';
  }
}

/**
 * The writeback of a sliced run: writes apply to the run's own document, and `intents` answers the
 * net change from the document the slice opened to the one the run ended with.
 */
export class SliceIntentRecorder implements ConfigWriteback {
  private document: RdcConfig;
  /** The document as the client last saved it: the slice's own, then each acknowledged flush's. */
  private saved: RdcConfig;
  /** Whether `saved` is a save of this run, or the settings as it read them. */
  private base: WriteIntents['base'] = 'read';
  /** The document each change was taken from: the run may write on while the change is on its way. */
  private readonly taken = new WeakMap<WriteIntents, RdcConfig>();

  constructor(
    base: RdcConfig,
    readonly target: SlicedTarget,
    private baseVersion: number,
    private readonly effective: EffectivePolicy,
    /** The pointers the slice carries: its leaves and those it names absent (run-slice.ts `runSlicePointers`). */
    readonly pointers: ReadonlySet<string> = new Set()
  ) {
    this.document = base;
    this.saved = base;
    this.bind(base);
  }

  get config(): RdcConfig {
    return this.document;
  }

  /**
   * The client saved `intents` as `version` (it acknowledged a flush): later intents are diffed from the document they were
   * taken from. What the run wrote while it waited for the answer is not among them, and leaves with the next ones.
   */
  markSaved(version: number, intents: WriteIntents): void {
    const taken = this.taken.get(intents);
    if (!taken) throw new Error('A change that this run did not send cannot be marked as saved.');
    this.saved = taken;
    this.baseVersion = version;
    this.base = 'saved';
  }

  write(edit: (config: RdcConfig) => RdcConfig): Promise<RdcConfig> {
    // On a copy: an edit may mutate the document it is given, and the base must stay what the slice opened.
    const next = edit(structuredClone(this.document));
    this.document = { ...next, version: this.saved.version };
    this.bind(this.document);
    return Promise.resolve(this.document);
  }

  /** The run's net config change since the client last saved it, or undefined when there is none. */
  intents(): WriteIntents | undefined {
    const intents = diffSections(wireSections(this.saved), wireSections(this.document));
    if (intents.length === 0) return undefined;
    const change: WriteIntents = {
      v: 2,
      storeId: this.target.storeId,
      configId: this.target.configId,
      teamId: this.target.teamId,
      baseVersion: this.baseVersion,
      base: this.base,
      intents,
    };
    this.taken.set(change, this.document);
    return change;
  }

  private bind(config: RdcConfig): void {
    recorders.set(config, this);
    bindConfigWriteback(config, this);
    bindEffectivePolicy(config, this.effective);
  }
}

/** What the store answers a pull with. */
interface PulledSlice {
  configData: string;
  sdk_derived: string;
  envelope: EncryptedConfigPayload['envelope'];
  policy?: unknown;
}

export interface OpenSlicedConfigOptions {
  chain: ConfigChain;
  sessionId: string;
  target: SlicedTarget;
  /** The store's org-level config, whose policy record is the org ceiling; null when it has none. */
  orgConfigId: string | null;
  policyHighWater: PolicyHighWater;
  slice: RunSlice;
  now?: () => number;
}

/** Refuse a slice that is expired or was cut for another config than the session runs against. */
function assertSliceFits(slice: RunSlice, target: SlicedTarget, now: number): void {
  try {
    assertRunSliceLive(slice, now);
  } catch (error) {
    throw new SliceRefusedError((error as Error).message);
  }
  const keys = slice.slice;
  if (
    keys.storeId !== target.storeId ||
    keys.configId !== target.configId ||
    (keys.teamId ?? null) !== target.teamId
  ) {
    throw new SliceRefusedError(
      `The config slice of this run was cut for config "${keys.configId}", not the config this session runs against ("${target.configId}").`
    );
  }
}

function storeReason(status: number, body: Record<string, unknown>, what: string): string {
  const error = typeof body.error === 'string' ? `: ${body.error}` : '';
  const code = typeof body.code === 'string' ? ` (${body.code})` : '';
  return `${what} was refused with HTTP ${status}${error}${code}`;
}

/** Open the run's document: the slice's leaves, its policy from the records, and its intent recorder. */
export async function openSlicedConfig(
  options: OpenSlicedConfigOptions
): Promise<SliceIntentRecorder> {
  const { chain, target, slice } = options;
  assertSliceFits(slice, target, (options.now ?? Date.now)());
  const op: ChainOperation = { sessionId: options.sessionId, reminted: false };
  const query = target.teamId ? `?teamId=${encodeURIComponent(target.teamId)}` : '';
  const answer = await chain.request(
    `/account/api/v1/configs/${encodeURIComponent(target.configId)}${query}`,
    {},
    op
  );
  if (answer.status >= 400) {
    throw new ConfigStoreError(
      `The executor could not fetch the config: ${storeReason(answer.status, answer.body, 'the config pull')}.`
    );
  }
  const pulled = answer.body as unknown as PulledSlice;
  const binding: ConfigBinding = target;
  const decrypted = await selectiveDecryptSlice(
    { envelope: pulled.envelope, encryptedBlob: pulled.configData },
    slice.slice,
    await importAesKey(fromBase64(pulled.sdk_derived)),
    binding
  );
  const effective = await loadEffectivePolicy({
    storeId: target.storeId,
    config: { configId: target.configId, teamId: target.teamId },
    ...('policy' in pulled ? { pulled: parsePolicyRecordField(pulled.policy) } : {}),
    orgConfigId: options.orgConfigId ?? orgConfigOf(slice),
    fetchRecord: async (configId, teamId) => {
      const teamQuery = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
      // The request path stays one literal template: the proxy's egress test scans every request call for a literal path.
      const record = await chain.request(
        `/account/api/v1/configs/${encodeURIComponent(configId)}/policy${teamQuery}`,
        {},
        op
      );
      if (record.status >= 400) {
        throw new ConfigStoreError(
          `The executor could not read the policy record of config ${configId}: ${storeReason(record.status, record.body, 'the policy record read')} (GET /configs/${encodeURIComponent(configId)}/policy).`
        );
      }
      return parsePolicyRecordField(record.body.policy);
    },
    key: (pointer: PolicyPointer) => policyKeyOf(slice, pointer),
    highWater: raisedBy(slice, target.storeId, options.policyHighWater),
  });
  const version = pulled.envelope.version;
  const config: RdcConfig = { ...fullConfigToRdcConfig(decrypted), version };
  return new SliceIntentRecorder(
    config,
    target,
    // What the run read, which can be newer than what the slice was cut from: its change is compared with that version.
    version,
    effective,
    runSlicePointers(slice)
  );
}

/** The org-level config the slice brings a policy key for: its policy counts even where the store names no such config. */
const orgConfigOf = (slice: RunSlice): string | null =>
  slice.policy.find(({ teamId }) => teamId === null)?.configId ?? null;

/** The marks of this container, and above them the newest version of each record the client has read itself. */
function raisedBy(slice: RunSlice, storeId: string, marks: PolicyHighWater): PolicyHighWater {
  const read = new Map(
    slice.policy.map(({ configId, teamId, version }) => [
      policyPointerKey({ storeId, configId, teamId }),
      version ?? 0,
    ])
  );
  return {
    get: (key) => Math.max(marks.get(key) ?? 0, read.get(key) ?? 0),
    raise: (key, version) => marks.raise(key, version),
  };
}

/** The slice's policy key of one pointer; a slice without it cannot judge the run. */
function policyKeyOf(slice: RunSlice, pointer: PolicyPointer) {
  const entry = slice.policy.find(
    (key) => key.configId === pointer.configId && key.teamId === pointer.teamId
  );
  if (!entry) {
    return Promise.reject(
      new SliceRefusedError(
        `The config slice of this run carries no policy key for config ${pointer.configId}, so the run cannot be judged.`
      )
    );
  }
  return importRunSlicePolicyKey(entry);
}
