/**
 * The clear descriptor of a sealed console run (PLAN-config-unlock-security Design E2-E3).
 *
 * A sealed run's body (params and positionals) is opaque to the account server, which still
 * decides whether the run needs a passkey tap, whether a Dangerously allow window or a recipe
 * grant may admit it, and records the run. Those decisions read exactly this descriptor: the path
 * key, the request id, the step digest, whether the run is a preview, whether it names a grand
 * repo, and the names of the resources it acts on (the run row's target: the resource-kind
 * positionals and options `consoleTargetOf` keeps, never a sensitive value). The client computes it from the request it seals, and the executor recomputes it from the
 * request it opened and refuses the run when any field differs, so a descriptor that lies about
 * its run never reaches a machine.
 *
 * `targetsGrand` is the shared rule of `auth/approval.ts`, so the account server, the web console and
 * the executor judge "grand" with one function.
 */

import { keyedStepDigest, type StepKey, type StepKeyRef } from '../advisory/step-digest.js';
import { contractSlotReadable } from '../advisory/step-display.js';
import { type ConsoleTarget, consoleTargetOf } from '../audit/console-events.js';
import { approvalTierOf, targetsGrand } from '../auth/approval.js';
import { satisfies } from '../auth/approval-tier.js';
import { isFirstLogin } from '../auth/first-login.js';
import { isPreviewRun } from '../auth/preview-run.js';
import { MASKED } from '../cli-contract/mask.js';
import type { ApprovalTier, ContractCommand } from '../cli-contract/types.js';
import { ExecChannelError, fromBase64Url, toBase64Url } from './exec-channel.js';

/** The header the client sends a sealed run's descriptor in: base64url of its JSON. */
export const RUN_DESCRIPTOR_HEADER = 'X-Console-Run';

export interface RunDescriptor {
  pathKey: string;
  requestId: string;
  /**
   * The keyed step digest of `{pathKey, params, positionals}` under the config's step key (AP17), the readable slots
   * of the contract row committed as tagged plain values: the digest the tap names. A value the contract marks
   * sensitive is masked before it is digested, so the digest says that one was given and never which.
   */
  digest: string;
  /** The config and content-key version the digest was keyed under; a rotation refuses a stale descriptor. */
  keyRef: StepKeyRef;
  preview: boolean;
  grand: boolean;
  /** The run gives a password for a first login on a machine (`isFirstLogin`), which always asks for a tap. */
  firstLogin: boolean;
  /** How the run is confirmed by the one rule (`approvalTierOf`), options included, which the server cannot see. */
  tier: ApprovalTier;
  /** The resource names the run acts on (`consoleTargetOf`), which the run row records. */
  target: ConsoleTarget;
}

/** The longest RUN_DESCRIPTOR_HEADER value a reader accepts. */
const MAX_DESCRIPTOR_CHARS = 8192;
/** Bounds of a descriptor's target: keys, list items and the characters of one name. */
const MAX_TARGET_KEYS = 32;
const MAX_TARGET_ITEMS = 64;
const MAX_TARGET_CHARS = 512;

/** The contract fields the descriptor reads. */
export interface DescribedCommand
  extends Pick<
    ContractCommand,
    | 'positionals'
    | 'options'
    | 'createsGrand'
    | 'readsGrandOnly'
    | 'repoArg'
    | 'preview'
    | 'reversibility'
    | 'severity'
  > {
  pathKey?: string;
}

export interface DescribedRequest {
  pathKey: string;
  requestId: string;
  params: Record<string, unknown>;
  positionals?: Record<string, unknown>;
}

/**
 * Whether a run acts on a grand repo (Design B3): the one shared rule of `auth/approval.ts`, which
 * the account server, the web console and the executor all judge "grand" with.
 */
export { targetsGrand };

/** A copy of `values` with every given value under one of `sensitive` masked. */
function maskedSlots(
  values: Record<string, unknown>,
  sensitive: ReadonlySet<string>
): Record<string, unknown> {
  const given = (value: unknown) => value !== undefined && value !== null && value !== false;
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      sensitive.has(key) && given(value) ? MASKED : value,
    ])
  );
}

/** The step a descriptor digests: what the contract marks sensitive is in it as given, and not as its value. */
function digestedStep(entry: DescribedCommand, request: DescribedRequest) {
  const options = entry.options.filter((o) => o.sensitive === true).map((o) => o.long);
  const positionals = entry.positionals.filter((p) => p.sensitive === true).map((p) => p.name);
  return {
    pathKey: request.pathKey,
    params: maskedSlots(request.params, new Set(options)),
    positionals: maskedSlots(request.positionals ?? {}, new Set(positionals)),
  };
}

/** The descriptor of one run, its digest keyed under the config's step key. */
export async function describeRun(
  entry: DescribedCommand,
  request: DescribedRequest,
  stepKey: StepKey
): Promise<RunDescriptor> {
  return {
    pathKey: request.pathKey,
    requestId: request.requestId,
    digest: await keyedStepDigest(
      digestedStep(entry, request),
      stepKey,
      contractSlotReadable(entry)
    ),
    keyRef: { configId: stepKey.configId, configKeyVersion: stepKey.configKeyVersion },
    preview: isPreviewRun(entry, request.params),
    grand: targetsGrand(entry, request),
    firstLogin: isFirstLogin(entry, request.params),
    tier: approvalTierOf(entry, request),
    target: consoleTargetOf(entry, {
      params: request.params,
      positionals: request.positionals ?? {},
    }),
  };
}

function isTargetName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TARGET_CHARS;
}

/** One target value as read from the wire: a name or a bounded list of names, or null. */
function parseTargetValue(value: unknown): string | string[] | null {
  if (isTargetName(value)) return value;
  if (!Array.isArray(value) || value.length > MAX_TARGET_ITEMS) return null;
  return value.every((item) => isTargetName(item)) ? (value as string[]) : null;
}

/** A descriptor's target as read from the wire, or null when it is malformed or out of bounds. */
function parseTarget(raw: unknown): ConsoleTarget | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_TARGET_KEYS) return null;
  const target: ConsoleTarget = {};
  for (const [key, value] of entries) {
    // `__proto__` would assign the prototype (or vanish) on a plain object, so the honest empty
    // target and a poisoned one could not be told apart: refuse the key outright.
    if (key.length === 0 || key.length > 128 || key === '__proto__') return null;
    const parsed = parseTargetValue(value);
    if (parsed === null) return null;
    target[key] = parsed;
  }
  return target;
}

function isTier(value: unknown): value is ApprovalTier {
  return value === 'none' || value === 'click' || value === 'tap';
}

/** A descriptor's key reference as read from the wire, or null when it is malformed. */
function parseKeyRef(raw: unknown): StepKeyRef | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { configId, configKeyVersion } = raw as Record<string, unknown>;
  if (typeof configId !== 'string' || configId.length === 0 || configId.length > 128) return null;
  if (typeof configKeyVersion !== 'number' || !Number.isSafeInteger(configKeyVersion)) return null;
  if (configKeyVersion < 0) return null;
  return { configId, configKeyVersion };
}

/** The target in one canonical form (keys sorted), so two equal targets compare equal. */
function canonicalTarget(target: ConsoleTarget): string {
  return JSON.stringify(
    Object.keys(target)
      .sort((a, b) => Number(a > b) - Number(a < b))
      .map((key) => [key, target[key]])
  );
}

export function encodeRunDescriptor(descriptor: RunDescriptor): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(descriptor)));
}

/** The descriptor a RUN_DESCRIPTOR_HEADER value carries, or null when it is malformed. */
export function decodeRunDescriptor(value: string | undefined | null): RunDescriptor | null {
  if (!value || value.length > MAX_DESCRIPTOR_CHARS) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(fromBase64Url(value))) as Partial<RunDescriptor>;
    if (
      typeof d.pathKey === 'string' &&
      d.pathKey.length > 0 &&
      d.pathKey.length <= 256 &&
      typeof d.requestId === 'string' &&
      d.requestId.length > 0 &&
      d.requestId.length <= 128 &&
      typeof d.digest === 'string' &&
      /^[0-9a-f]{64}$/.test(d.digest) &&
      typeof d.preview === 'boolean' &&
      typeof d.grand === 'boolean'
    ) {
      const target = parseTarget(d.target);
      const keyRef = parseKeyRef(d.keyRef);
      if (!target || !keyRef) return null;
      return {
        pathKey: d.pathKey,
        requestId: d.requestId,
        digest: d.digest,
        keyRef,
        preview: d.preview,
        grand: d.grand,
        // A client from before the field names none; the executor refuses it when the run is one.
        firstLogin: d.firstLogin === true,
        // Nor a tier: it counts as none, and the executor refuses the run when it needs the passkey.
        tier: isTier(d.tier) ? d.tier : 'none',
        target,
      };
    }
  } catch {
    // falls through
  }
  return null;
}

/**
 * The executor's check: the clear descriptor must equal the one recomputed from the request it
 * opened under the step key its slice carries, field by field. Throws EXEC_RUN_DESCRIPTOR_MISMATCH
 * naming the first field that differs; a descriptor keyed under another config or content-key
 * version than that key (a rotation since the approval) is refused before any digest is compared.
 */
export async function verifyRunDescriptor(
  clear: RunDescriptor | null,
  entry: DescribedCommand,
  opened: DescribedRequest,
  stepKey: StepKey
): Promise<RunDescriptor> {
  if (!clear) {
    throw new ExecChannelError(
      'A sealed run carries no descriptor.',
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  }
  if (
    clear.keyRef.configId !== stepKey.configId ||
    clear.keyRef.configKeyVersion !== stepKey.configKeyVersion
  ) {
    throw new ExecChannelError(
      "The run descriptor's keyRef names another config key than the run's slice.",
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  }
  const actual = await describeRun(entry, opened, stepKey);
  compareDescriptor(clear, actual);
  return actual;
}

function compareDescriptor(clear: RunDescriptor, actual: RunDescriptor): void {
  for (const field of [
    'pathKey',
    'requestId',
    'digest',
    'preview',
    'grand',
    'firstLogin',
  ] as const) {
    if (clear[field] !== actual[field]) {
      throw new ExecChannelError(
        `The run descriptor's ${field} does not match the sealed request.`,
        'EXEC_RUN_DESCRIPTOR_MISMATCH'
      );
    }
  }
  // A click is no proof, so only a passkey that is owed and not named matters. A page from before the rule names none.
  if (!satisfies(clear.tier, actual.tier) && actual.tier === 'tap') {
    throw new ExecChannelError(
      'The run needs a passkey, and its descriptor says that it does not. Reload the page and try again.',
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  }
  if (canonicalTarget(clear.target) !== canonicalTarget(actual.target)) {
    throw new ExecChannelError(
      "The run descriptor's target does not match the sealed request.",
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  }
}
