/**
 * The slice side of one sealed `--proxy` run (PLAN-config-unlock-security Design E4): what each of
 * its sealed requests carries beside its body, and how the config changes it reports are saved.
 *
 *   - The command carries the run's slice and its run tail scope key (proxy-slice.ts), so the
 *     executor, which holds no key of its own, opens exactly the leaves the command reads and seals
 *     the run's output tail under a key of this run alone.
 *   - A `config-intents` line (the run's change before its next machine call) is saved here and
 *     answered on the same session (`POST /v1/command/intents`): saved with the version the push
 *     produced, or not with the reason, which fails the run before the machine is touched.
 *   - The result line's `configIntents` (the change after the last machine call) and a poll's
 *     (the change of the steps that poll settled) are saved with no answer.
 *
 * A change that could not be saved fails the run's outcome, naming why.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import { getCommand } from '@rediacc/shared/cli-contract';
import {
  type ConfigIntentsAck,
  PROXY_ROUTES,
  type StreamLine,
} from '@rediacc/shared/cli-contract/wire';
import {
  type RequestKeys,
  type RunSlice,
  type SealedPass,
  stepKeyOfSlice,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import {
  beforeMachineCall,
  documentFromSections,
  type RequestNames,
  requestNames,
  type SliceRequest,
} from '@rediacc/shared/config-slices';
import { t } from '../../i18n/index.js';
import { EXIT_CODES } from '../../types/index.js';
import { outputService } from '../core/output.js';
import { deleteCommand, typedRef } from '../repo/exact-ref.js';
import { describeProxyFailure } from './proxy-client-support.js';
import type { ProxyCommandOutcome } from './proxy-follow.js';
import type { SealedProxyRequest, SealedProxySession } from './proxy-sealed-session.js';
import {
  type IntentsSaved,
  type ProxySliceHandle,
  type ProxySlicer,
  runResultKeyFor,
  runTailKeyFor,
} from './proxy-slice.js';

/** The longest reason an intents answer carries (ConfigIntentsAckSchema). */
const ACK_MESSAGE_MAX = 2000;

/** What a sealed request carries beside its body: the run's slice, its scoped keys and its approval. */
export interface SealedExtras {
  slice?: RunSlice;
  keys?: RequestKeys;
  pass?: SealedPass;
}

export interface RunSlicingDeps {
  /** Cuts slices and saves intents; absent, requests carry no slice (a fake executor that needs none). */
  slicer: ProxySlicer | undefined;
  cek: () => Promise<CryptoKey>;
  orgId: () => Promise<string | undefined>;
  /** The executor's base URL and the clear headers of a request to it. */
  baseUrl: string;
  headers: () => Promise<Record<string, string>>;
}

export type ConfigIntentsLine = Extract<StreamLine, { kind: 'config-intents' }>;

/** A run as its slice is cut for it: the command, and the names that it gave. */
export type FollowedRun = SliceRequest & { requestId: string };

export class ProxyRunSlicing {
  /** The command's slice, cut once per run: every attempt of the run carries the same one. */
  private handle: ProxySliceHandle | undefined;
  private extras: SealedExtras | undefined;
  /** Why a change of this run was not saved, once one was not. */
  private failure: string | undefined;
  /** The changes that were saved and answered: a repeat of an approved run hears of them again. */
  private readonly answered = new Set<string>();

  constructor(
    private readonly deps: RunSlicingDeps,
    private readonly request: FollowedRun,
    private readonly pass?: SealedPass
  ) {}

  /** The key that the values of this run are hashed under, and the config that it goes on; undefined with no slicer. */
  async approvalBasis(): Promise<{ stepKey: StepKey; config: RdcConfig } | undefined> {
    const { slice } = await this.commandExtras();
    if (!slice || !this.handle) return undefined;
    const { cut, configId } = this.handle;
    const config = documentFromSections(cut, { id: configId, version: slice.baseVersion });
    return { stepKey: stepKeyOfSlice(slice), config };
  }

  /** The command's slice and its run tail scope key. */
  async commandExtras(): Promise<SealedExtras> {
    if (this.extras) return this.extras;
    const cek = await this.deps.cek();
    this.handle = this.deps.slicer ? await this.deps.slicer.cut(this.request, cek) : undefined;
    const orgId = await this.deps.orgId();
    const tail = orgId ? await runTailKeyFor(cek, orgId, this.request.requestId) : undefined;
    const generation = this.handle?.cekGeneration;
    const result =
      orgId && generation !== undefined
        ? await runResultKeyFor(cek, orgId, this.request.requestId, generation)
        : undefined;
    this.extras = {
      ...(this.handle ? { slice: this.handle.slice } : {}),
      ...(tail ? { keys: { v: 1, tail, ...(result ? { result } : {}) } } : {}),
      ...(this.pass ? { pass: this.pass } : {}),
    };
    return this.extras;
  }

  /** A slice cut again, with a fresh expiry, for a poll of the run's job; undefined with no slicer. */
  async pollSlice(): Promise<ProxySliceHandle | undefined> {
    if (!this.deps.slicer) return undefined;
    return this.deps.slicer.cut(this.request, await this.deps.cek());
  }

  /** Save write intents on the command's slice, or on the poll slice `handle`. */
  async save(raw: unknown, handle = this.handle): Promise<IntentsSaved> {
    const saved = await this.apply(raw, handle);
    if (saved.ok && saved.leftOut) {
      const names = saved.leftOut.join(', ');
      outputService.warn(t('services.resourceState.notesLeftOut', { names }));
    }
    return saved;
  }

  private async apply(raw: unknown, handle: ProxySliceHandle | undefined): Promise<IntentsSaved> {
    const saved: IntentsSaved =
      handle && this.deps.slicer
        ? await this.deps.slicer.apply(handle, raw)
        : {
            ok: false,
            message: 'The executor returned a config change for a run that sent no slice.',
          };
    if (!saved.ok) this.failure ??= saved.message;
    return saved;
  }

  /** Save a `config-intents` line's change, then answer it on `session`, the run's own. */
  async answer(line: ConfigIntentsLine, session: SealedProxySession): Promise<void> {
    if (this.answered.has(line.flushId)) return;
    const saved = beforeMachineCall(await this.apply(line.intents, this.handle));
    if (!saved.ok) this.failure ??= saved.message;
    const ack: ConfigIntentsAck = saved.ok
      ? { flushId: line.flushId, ok: true, version: saved.version }
      : { flushId: line.flushId, ok: false, message: saved.message.slice(0, ACK_MESSAGE_MAX) };
    try {
      const response = await session.send(await this.ackRequest(ack));
      if (response.ok) {
        this.answered.add(line.flushId);
        await response.body?.cancel();
      } else this.failure ??= await describeProxyFailure(response);
    } catch (error) {
      this.failure ??= `the executor could not be told the change was saved: ${(error as Error).message}`;
    }
  }

  private async ackRequest(ack: ConfigIntentsAck): Promise<SealedProxyRequest> {
    return {
      url: `${this.deps.baseUrl}${PROXY_ROUTES.commandIntents}`,
      method: 'POST',
      executorPath: PROXY_ROUTES.commandIntents,
      headers: await this.deps.headers(),
      body: JSON.stringify(ack),
    };
  }

  /** The names that the run gave: what a later process needs to cut this slice again, and no other value of the run. */
  get names(): RequestNames | undefined {
    const entry = getCommand(this.request.pathKey);
    return entry && requestNames(entry, this.request);
  }

  /** That a change of the run was not saved, and why; undefined when each was. */
  private get unsaved(): string | undefined {
    return this.failure && `The config change of this run was not saved: ${this.failure}`;
  }

  /** Throws when a change of the run was not saved. */
  assertSaved(): void {
    if (this.unsaved !== undefined) throw new Error(this.unsaved);
  }

  /** The outcome, failed naming why when a change of the run was not saved. */
  settle(outcome: ProxyCommandOutcome): ProxyCommandOutcome {
    if (this.unsaved === undefined) return outcome;
    return {
      ...outcome,
      success: false,
      exitCode: outcome.exitCode === 0 ? EXIT_CODES.GENERAL_ERROR : outcome.exitCode,
      error: `${this.unsaved}${this.deletedImageNote(outcome)}`,
    };
  }

  /**
   * What an unsaved `repo delete` left behind. A delete changes the machine first, so a run that
   * succeeded there removed the image or set it aside, and the entry stays; a second delete only
   * settles the entry. Empty for a run that failed on its own: nothing says the image is gone.
   */
  private deletedImageNote(outcome: ProxyCommandOutcome): string {
    const ref = this.request.positionals?.ref;
    if (this.request.pathKey !== 'repo delete' || !outcome.success || typeof ref !== 'string') {
      return '';
    }
    return ` The machine has deleted "${ref}" or set it aside, and its entry is still in the config. Run \`${deleteCommand(typedRef(ref), undefined, '--yes')}\` without --proxy to settle the entry.`;
  }
}
