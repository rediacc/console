/**
 * The account's own key, slot, machine-secret and passkey-policy changes as approval steps (PLAN-cli-approval-tap D3, AP5, AP17).
 *
 * Each change is its own step path, carried to the account server in `X-Console-Step` beside the tap or receipt
 * that admits it. Its target slots (the store, or the organization while it has none, the slot method, the machine secret's name, scope and id, the
 * rotation, the policy and its values) travel readable as tagged plain values (operator ruling "Readable targets, secrets hashed",
 * ASKED:2026-12-17T06:54Z), so the server holds each one to the field of the request it arrived on: a step for
 * store A never admits a change to store B. Every other slot travels only as a keyed value hash.
 *
 * None of these paths is a CLI contract command, so this table, not the contract's display class, names which
 * slots are readable; `plainValueSlots`, `hashedRaiseStep` and `runStepDigest` read it through
 * {@link stepSlotReadable}, and the web client and the server read it here.
 */

import {
  type DigestStep,
  hashStep,
  isHashedStepValue,
  isPlainStepValue,
  PLAIN_VALUE_KEY,
  plainTaggedSlots,
  type SlotReadable,
  type StepKey,
} from '../advisory/step-digest.js';
import { toBase64Url } from '../config-crypto/exec-channel.js';

/** The header that carries a key change's keyed wire step: base64url of its JSON. */
export const KEY_CHANGE_STEP_HEADER = 'X-Console-Step';

/** The header that carries an action-request receipt: base64url of its JSON. */
export const KEY_CHANGE_RECEIPT_HEADER = 'X-Console-Receipt';

/** The header that carries a session tap: the in-tab passkey assertion for this exact change. */
export const KEY_CHANGE_APPROVAL_HEADER = 'X-Console-Approval';

/** The target slots of each key change, in the request field names the server compares them to. */
export const KEY_CHANGE_TARGETS = {
  'vault setup': ['orgId'],
  'vault store delete': ['storeId'],
  'vault rotate-key begin': ['storeId'],
  // An open change that somebody left behind, or that is in the way: ended by the person who began it, or by an owner.
  'vault rotate-key end': ['storeId', 'rotationId'],
  // `parts`: how many versions went up before, and one digest over them (config-crypto/key-change-parts.ts).
  'vault rotate-key complete': ['storeId', 'rotationId', 'parts'],
  'vault slot add': ['storeId', 'method'],
  'vault slot remove': ['storeId', 'method'],
  'vault machine-secret add': ['storeId', 'label', 'teamId', 'configId'],
  'vault machine-secret remove': ['storeId', 'id'],
  // `versions` is the ascending list with commas; `nothingLeft` is "true" when no older version stays.
  'vault versions erase': ['storeId', 'configId', 'teamId', 'versions', 'nothingLeft'],
  'vault policy set': ['storeId', 'policy', 'enabled', 'revokeNonPasskeySlots'],
} as const satisfies Record<string, readonly string[]>;

export type KeyChangePath = keyof typeof KEY_CHANGE_TARGETS;

/** The target values of one change, keyed by its target slots; an absent optional target is the empty string. */
export type KeyChangeTargets<P extends KeyChangePath> = Record<
  (typeof KEY_CHANGE_TARGETS)[P][number],
  string
>;

/** Whether a step path is one of the account's own key changes. */
export function isKeyChangePath(pathKey: string): pathKey is KeyChangePath {
  return Object.hasOwn(KEY_CHANGE_TARGETS, pathKey);
}

/** The readable slots of a key change: its target params, nothing else. */
export function keyChangeSlotReadable(pathKey: KeyChangePath): SlotReadable {
  const targets: readonly string[] = KEY_CHANGE_TARGETS[pathKey];
  return (where, key) => where === 'params' && targets.includes(key);
}

/** The keyed wire step of a change: its targets readable, the config key named. */
export function keyChangeStep<P extends KeyChangePath>(
  pathKey: P,
  targets: KeyChangeTargets<P>,
  stepKey: StepKey
): Promise<DigestStep> {
  return hashStep(
    { pathKey, params: { ...targets }, positionals: {} },
    stepKey,
    keyChangeSlotReadable(pathKey)
  );
}

/** The `X-Console-Step` header value of a wire step. */
export function stepHeaderValue(step: DigestStep): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(step)));
}

/**
 * Why a wire step does not describe the change in hand, or null when it does: each target slot must arrive as a
 * tagged plain value equal to the request's own field, and no other slot may hold a plain value. A hashed or
 * absent target, one naming another value, or a stray plain slot answers the slot it failed on, so a receipt for
 * one change is never paired with another.
 */
export function keyChangeTargetMismatch(
  step: DigestStep,
  pathKey: KeyChangePath,
  change: Readonly<Record<string, string>>
): { slot: string; why: 'hashed' | 'absent' | 'differs' | 'plain' } | null {
  if (step.pathKey !== pathKey) return { slot: 'pathKey', why: 'differs' };
  for (const slot of KEY_CHANGE_TARGETS[pathKey] as readonly string[]) {
    const value = step.params?.[slot];
    if (isHashedStepValue(value)) return { slot, why: 'hashed' };
    if (!isPlainStepValue(value)) return { slot, why: 'absent' };
    if (value[PLAIN_VALUE_KEY] !== (change[slot] ?? '')) return { slot, why: 'differs' };
  }
  // A plain value outside the targets would travel readable where the module contract allows only a hash.
  const readable = keyChangeSlotReadable(pathKey);
  const stray = plainTaggedSlots(step).find(({ where, key }) => !readable(where, key));
  if (stray) return { slot: stray.key, why: 'plain' };
  return null;
}
