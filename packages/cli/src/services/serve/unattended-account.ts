/**
 * The account calls of an unattended run, made with the executor's own token (PLAN-ai-security-fixes-mobile Design
 * C2-C5, PLAN-config-unlock-security Design E6-E7): the window heartbeat, an approved slice's sealed text and the
 * configs it opens, and a machine key's slice.
 */

import { z } from 'zod';
import { deadlineFetch } from './account-fetch.js';
import type { HeartbeatAnswer } from './unattended.js';

/** An approved slice as `GET /portal/executor-slices/:id/sealed` serves it: still sealed to its recipient. */
export interface SealedSlice {
  id: string;
  kind: 'window' | 'routine' | 'machine-key';
  sealed: string;
  /** Epoch milliseconds; the sealed binding names the same. */
  expiresAt: number;
  recipientFingerprint: string;
  configIds: string[];
}

/** A machine key as `GET /portal/unattended/machine-keys/:id/sealed` serves it: its public key and its slice. */
export interface SealedMachineKey {
  id: string;
  publicKey: string;
  slice: { id: string; sealed: string; expiresAt: number; configIds: string[] };
}

const heartbeatAnswerSchema = z.object({
  state: z.enum(['open', 'ending', 'stopped', 'closed']),
  endChoice: z.enum(['continue', 'remove']).nullable(),
  endsAt: z.string(),
  removeBy: z.string(),
  stopNewWork: z.boolean(),
  dropKey: z.boolean(),
});

/** Account calls of the executor's own token: the window heartbeat and the machine key's sealed copy. */
export interface ExecutorAccountOptions {
  accountUrl: string;
  /** The executor's own token; carries proxy:exec. */
  executorToken: string;
  fetchImpl?: typeof fetch;
}

export async function accountJson(
  options: ExecutorAccountOptions,
  path: string,
  init: RequestInit
): Promise<unknown> {
  const doFetch = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
  const response = await doFetch(`${options.accountUrl.replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${options.executorToken}`,
      'content-type': 'application/json',
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { code?: unknown } | null)?.code;
    const error = (body as { error?: unknown } | null)?.error;
    throw new AccountCallError(
      `${path} answered ${response.status}${typeof error === 'string' ? `: ${error}` : ''}`,
      response.status,
      typeof code === 'string' ? code : undefined
    );
  }
  return body;
}

/** An account call that answered a refusal; `status` 410 is a revoked or expired slice or machine key. */
export class AccountCallError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'AccountCallError';
  }
}

/** `POST /portal/unattended/windows/:id/heartbeat` with this executor's id (account box UW1). */
export function createWindowHeartbeat(
  options: ExecutorAccountOptions & { executorId: () => Promise<string> }
): (windowId: string) => () => Promise<HeartbeatAnswer> {
  return (windowId) => async () => {
    const body = await accountJson(
      options,
      `/account/api/v1/portal/unattended/windows/${encodeURIComponent(windowId)}/heartbeat`,
      { method: 'POST', body: JSON.stringify({ executorId: await options.executorId() }) }
    );
    return heartbeatAnswerSchema.parse(body);
  };
}

const sliceIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);

const sealedSliceSchema = z.object({
  id: sliceIdSchema,
  kind: z.enum(['window', 'routine', 'machine-key']),
  sealed: z.string().min(1),
  expiresAt: z.number(),
  recipientFingerprint: z.string(),
  configIds: z.array(z.string()),
});

/** `GET /portal/executor-slices/:id/sealed` with the executor's token; a revoked or expired slice throws a 410. */
export async function fetchSealedSlice(
  options: ExecutorAccountOptions,
  sliceId: string
): Promise<SealedSlice> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/executor-slices/${encodeURIComponent(sliceId)}/sealed`,
    { method: 'GET' }
  );
  return sealedSliceSchema.parse(body);
}

const sealedMachineKeySchema = z.object({
  id: z.string(),
  publicKey: z.string(),
  slice: z.object({
    id: sliceIdSchema,
    sealed: z.string().min(1),
    expiresAt: z.number(),
    configIds: z.array(z.string()),
  }),
});

/** `GET /portal/unattended/machine-keys/:id/sealed` with the executor's token; a revoked key or slice throws a 410. */
export async function fetchSealedMachineKey(
  options: ExecutorAccountOptions,
  keyId: string
): Promise<SealedMachineKey> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/unattended/machine-keys/${encodeURIComponent(keyId)}/sealed`,
    { method: 'GET' }
  );
  return sealedMachineKeySchema.parse(body);
}

/** One config of the org's store, still sealed, as `GET /portal/executor-slices/:id/configs` serves it. */
const sliceConfigSchema = z.object({
  sdk_derived: z.string(),
  configData: z.string(),
  envelope: z.looseObject({
    configId: z.string(),
    teamId: z.string().nullable(),
    version: z.number(),
  }),
  hmac: z.string().nullable().optional(),
  policy: z.unknown().optional(),
});
const sliceConfigsSchema = z.object({
  storeId: z.string(),
  cekGeneration: z.number(),
  configs: z.array(sliceConfigSchema),
});

/** `GET /portal/executor-slices/:id/configs` with the executor's token; a revoked or expired slice throws a 410. */
export async function fetchSliceConfigs(
  options: ExecutorAccountOptions,
  sliceId: string
): Promise<z.infer<typeof sliceConfigsSchema>> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/executor-slices/${encodeURIComponent(sliceId)}/configs`,
    { method: 'GET' }
  );
  return sliceConfigsSchema.parse(body);
}
