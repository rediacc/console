/**
 * The clear descriptor of a sealed console run (PLAN-config-unlock-security Design E2-E3).
 *
 * A sealed run's body (params and positionals) is opaque to the account server, which still
 * decides whether the run needs a passkey tap, whether a Dangerously allow window or a recipe
 * grant may admit it, and records the run. Those decisions read exactly this descriptor: the path
 * key, the request id, the step digest, whether the run is a preview, and whether it names a grand
 * repo. The client computes it from the request it seals, and the executor recomputes it from the
 * request it opened and refuses the run when any field differs, so a descriptor that lies about
 * its run never reaches a machine.
 *
 * `targetsGrand` lives here so the account server and the executor judge "grand" with one function.
 */

import { stepDigest } from '../advisory/step-digest.js';
import { isPreviewRun } from '../auth/preview-run.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { parseRef } from '../ref/index.js';
import { ExecChannelError, fromBase64Url, toBase64Url } from './exec-channel.js';

/** The header the client sends a sealed run's descriptor in: base64url of its JSON. */
export const RUN_DESCRIPTOR_HEADER = 'X-Console-Run';

export interface RunDescriptor {
  pathKey: string;
  requestId: string;
  /** stepDigest of `{pathKey, params, positionals}`. */
  digest: string;
  preview: boolean;
  grand: boolean;
}

/** The contract fields the descriptor reads. */
export interface DescribedCommand
  extends Pick<
    ContractCommand,
    'positionals' | 'options' | 'createsGrand' | 'readsGrandOnly' | 'repoArg' | 'preview'
  > {
  pathKey?: string;
}

export interface DescribedRequest {
  pathKey: string;
  requestId: string;
  params: Record<string, unknown>;
  positionals?: Record<string, unknown>;
}

/** A repo ref names a grand repo when it is bare, carries the reserved `base` tag, or does not parse. */
function namesGrand(value: unknown): boolean {
  const refs = Array.isArray(value) ? value : [value];
  return refs.some((ref) => {
    if (typeof ref !== 'string' || ref.length === 0) return false;
    try {
      const tag = parseRef(ref).tag;
      return tag === undefined || tag === 'base';
    } catch {
      return true;
    }
  });
}

/**
 * Whether a run acts on a grand repo (Design B3): the command creates one, or a repo-ref positional
 * or option names a bare ref. Judged from the request alone, so a bare ref counts as grand whatever
 * the config says; a command that only reads the grand repo and writes a fork does not count.
 */
function positionalNamesGrand(
  entry: Pick<ContractCommand, 'positionals'>,
  positionals: Record<string, unknown>
): boolean {
  return entry.positionals.some(
    (positional) => positional.kind === 'repo-ref' && namesGrand(positionals[positional.name])
  );
}

function optionNamesGrand(
  entry: Pick<ContractCommand, 'options' | 'repoArg'>,
  params: Record<string, unknown>
): boolean {
  return entry.options.some(
    (option) =>
      (option.long === entry.repoArg || (option.kinds ?? []).includes('repo')) &&
      namesGrand(params[option.long])
  );
}

export function targetsGrand(
  entry: Pick<
    ContractCommand,
    'positionals' | 'options' | 'createsGrand' | 'readsGrandOnly' | 'repoArg'
  >,
  request: { params: Record<string, unknown>; positionals?: Record<string, unknown> }
): boolean {
  if (entry.readsGrandOnly) return false;
  if (entry.createsGrand) return true;
  return (
    positionalNamesGrand(entry, request.positionals ?? {}) ||
    optionNamesGrand(entry, request.params)
  );
}

/** The descriptor of one run. */
export async function describeRun(
  entry: DescribedCommand,
  request: DescribedRequest
): Promise<RunDescriptor> {
  return {
    pathKey: request.pathKey,
    requestId: request.requestId,
    digest: await stepDigest({
      pathKey: request.pathKey,
      params: request.params,
      positionals: request.positionals ?? {},
    }),
    preview: isPreviewRun(entry, request.params),
    grand: targetsGrand(entry, request),
  };
}

export function encodeRunDescriptor(descriptor: RunDescriptor): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(descriptor)));
}

/** The descriptor a RUN_DESCRIPTOR_HEADER value carries, or null when it is malformed. */
export function decodeRunDescriptor(value: string | undefined | null): RunDescriptor | null {
  if (!value || value.length > 4096) return null;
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
      return {
        pathKey: d.pathKey,
        requestId: d.requestId,
        digest: d.digest,
        preview: d.preview,
        grand: d.grand,
      };
    }
  } catch {
    // falls through
  }
  return null;
}

/**
 * The executor's check: the clear descriptor must equal the one recomputed from the request it
 * opened, field by field. Throws EXEC_RUN_DESCRIPTOR_MISMATCH naming the first field that differs.
 */
export async function verifyRunDescriptor(
  clear: RunDescriptor | null,
  entry: DescribedCommand,
  opened: DescribedRequest
): Promise<RunDescriptor> {
  if (!clear) {
    throw new ExecChannelError(
      'A sealed run carries no descriptor.',
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  }
  const actual = await describeRun(entry, opened);
  for (const field of ['pathKey', 'requestId', 'digest', 'preview', 'grand'] as const) {
    if (clear[field] !== actual[field]) {
      throw new ExecChannelError(
        `The run descriptor's ${field} does not match the sealed request.`,
        'EXEC_RUN_DESCRIPTOR_MISMATCH'
      );
    }
  }
  return actual;
}
