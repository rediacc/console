/**
 * A person's yes to delete one original, checked by the executor that asked. The account server hands the answer over and
 * is not believed: the seal is the executor's own, and the passkey's key comes from the connection's slice.
 */
import { z } from 'zod';
import {
  askOf,
  checkDeleteAsk,
  deleteChallenge,
  deleteNameOf,
  isTypedName,
} from './delete-approval.js';
import { DeleteQuestionSchema, SignedNameSchema } from './delete-wire.js';
import { type PasskeyVerifyKey, verifyPasskeySignature } from './passkey-signature.js';
import { ReceiptAssertionSchema } from './request.js';

const DeleteReceiptSchema = z.object({
  requestId: z.string(),
  digest: z.string(),
  requesterId: z.string(),
  nonce: z.string().min(1),
  assertion: ReceiptAssertionSchema,
});

export interface ExpectedDelete {
  digest: string;
  /** The app as the call names it, with tag and machine; its name is what the person typed. */
  ref: string;
  guid: string;
  requesterId: string;
  requestId: string;
  key: PasskeyVerifyKey;
  secret: Uint8Array;
  now: number;
}

/**
 * The seal of the question a person said yes to, when everything about the answer is right; undefined otherwise. In
 * order: the form, the call in hand, this executor's own seal and clock, the passkey's signature, then the typed name
 * under the key that this signature covers.
 */
export async function approvedDelete(
  { receipt, deletion, typed }: Readonly<Record<string, unknown>>,
  expected: ExpectedDelete
): Promise<string | undefined> {
  const answer = DeleteReceiptSchema.safeParse(receipt);
  const question = DeleteQuestionSchema.safeParse(deletion);
  const name = SignedNameSchema.safeParse(typed);
  const wanted = deleteNameOf(expected.ref);
  if (!answer.success || !question.success || !name.success || wanted === null) return undefined;
  const { requestId, digest, requesterId, nonce, assertion } = answer.data;
  const { guid, seal } = question.data;
  const same =
    digest === expected.digest &&
    guid === expected.guid &&
    requesterId === expected.requesterId &&
    requestId === expected.requestId;
  if (!same) return undefined;
  const ask = await askOf(expected.digest, question.data);
  if (!(await checkDeleteAsk(ask, seal, expected.secret, expected.now)).ok) return undefined;
  const { pageKey } = name.data;
  const challenge = await deleteChallenge(ask, { seal, nonce, pageKey });
  const signed = await verifyPasskeySignature(assertion, expected.key, challenge);
  return signed.ok && (await isTypedName(name.data, challenge, wanted)) ? seal : undefined;
}
