/**
 * Form tokens and secret handles of the `ask_form` card (agent/plans/PLAN-ai-ask-form.md D2 and D5).
 *
 * A turn that shows a form asks this ledger for a token, minted like an approval token
 * (approvals.ts): 32 random bytes, handed out once in the `form` event and kept here only as its
 * SHA-256, bound to the verified principal, the conversation and the tool call, with the asked form
 * kept beside it so the submit route rechecks the user's final values against what was asked. A
 * submit or cancel redeems the token once: an unknown token (forged, spent or expired) and one
 * presented by another principal, conversation or tool call answer the same {@link AI_FORM_UNKNOWN},
 * and a spent token presented again with its own bindings answers `AI_FORM_ANSWERED`.
 *
 * A submit puts each secret the user typed here as a handle: 32 random bytes, bound to the
 * principal, the conversation, the tool call, the command's index in the form, the field and the
 * hash of the command's MASKED argv (`maskedFormCommand`, then `argvHashOf`), so the masked command
 * a grant names and the filled command a dispatch runs take the same handle. The resume run takes it
 * once and drops it. A second take, an expired or forged handle, or a take under any other binding
 * answers {@link AI_FORM_HANDLE_SPENT} and gives nothing; a mismatched take leaves the handle for its
 * own command, so a tampered take cannot burn the real one. No refusal names the value.
 *
 * Everything is RAM only, with the approval TTL: an executor restart forgets every token and handle,
 * which fails closed. The page asks before each submit that its form is held (`renewForm`), and a form that is not is
 * checked again and gets a new token (ai-form-routes.ts), so no card stands there with a token that is gone.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  AI_FORM_ANSWERED,
  AI_FORM_HANDLE_SPENT,
  type AskFormInput,
  maskedFormCommand,
} from '@rediacc/shared/ai/form';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import type { SessionPrincipal } from '../serve/sessions.js';
import { APPROVAL_TTL_MS } from './approval-time.js';
import { argvHashOf } from './approvals.js';

/** The code of a form token that is not pending for the bindings presented. */
export const AI_FORM_UNKNOWN = 'AI_FORM_UNKNOWN';

/** What a second answer to one form is told. */
export const FORM_ANSWERED =
  'This form was already answered; a form is submitted or cancelled once.';

/** Pending forms and live handles kept at once; the oldest is dropped beyond this. */
const MAX_ENTRIES = 10_000;

/** Spent form tokens kept to explain a repeated answer; the oldest is forgotten beyond this. */
const MAX_SPENT = 10_000;

/** Bytes of entropy in one token or handle. */
const TOKEN_BYTES = 32;

const principalKeyOf = (principal: SessionPrincipal): string =>
  `${principal.orgId}\u0000${principal.userId}`;

const keyOf = (token: string): string => createHash('sha256').update(token).digest('hex');

/** The hash of a form command's masked argv: what a handle is bound to. */
function maskedArgvHash(argv: AiApprovalCommand): string {
  const masked = maskedFormCommand(getCommand(argv.pathKey), argv);
  return argvHashOf({ pathKey: argv.pathKey, ...masked });
}

/** Drop the oldest entry of a map beyond `max`. */
function capped<V>(map: Map<string, V>, max: number): void {
  if (map.size < max) return;
  const oldest = map.keys().next().value;
  if (oldest !== undefined) map.delete(oldest);
}

interface Bindings {
  principalKey: string;
  conversationId: string;
  toolCallId: string;
  expiresAtMs: number;
}

interface PendingForm extends Bindings {
  form: AskFormInput;
}

interface SecretHandle extends Bindings {
  command: number;
  field: string;
  argvHash: string;
  value: string;
}

/** One redeem of a form token, as the submit route presents it. */
export interface FormRedeem {
  principal: SessionPrincipal;
  conversationId: string;
  toolCallId: string;
  formToken: string;
}

/** A redeemed form, or why the token was refused. */
export type FormRedeemVerdict =
  | { ok: true; form: AskFormInput }
  | { ok: false; status: 404 | 409; code: string; message: string };

/** What a secret handle is bound to. `argv` may be masked or filled: the ledger masks it. */
export interface FormHandleBinding {
  principal: SessionPrincipal;
  conversationId: string;
  toolCallId: string;
  /** The command's index in the form. */
  command: number;
  /** The secret field the handle fills. */
  field: string;
  argv: AiApprovalCommand;
}

/** A taken secret, or the refusal of the take. */
export type SecretTake =
  { ok: true; value: string } | { ok: false; code: typeof AI_FORM_HANDLE_SPENT; message: string };

/** The ledger seam the loop host and the form route use. */
export interface AiForms {
  /** Mint the single-use token of one shown form. */
  issueForm(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    form: AskFormInput
  ): string;
  /** Give a pending form its whole time again: `held`, or why it cannot be (`answered`, or not known here). */
  renewForm(redeem: FormRedeem): 'held' | 'answered' | 'unknown';
  /** Redeem a form token once: the asked form, or the refusal. */
  redeemForm(redeem: FormRedeem): FormRedeemVerdict;
  /** Keep one secret the user typed and answer its single-use handle. */
  putSecret(binding: FormHandleBinding, value: string): string;
  /** Take a handle's secret once, under exactly its bindings. */
  takeSecret(handle: string, binding: FormHandleBinding): SecretTake;
}

const SPENT: SecretTake = {
  ok: false,
  code: AI_FORM_HANDLE_SPENT,
  message:
    'The secret this command needs was already used, has expired, or belongs to another command; submit the form again.',
};

export class AiFormLedger implements AiForms {
  /** Pending forms by the hex SHA-256 of their token. */
  private readonly forms = new Map<string, PendingForm>();
  /** Redeemed form tokens by the hex SHA-256 of the token, to explain a repeated answer. */
  private readonly spent = new Map<string, Bindings>();
  /** Live secret handles by the hex SHA-256 of the handle. */
  private readonly handles = new Map<string, SecretHandle>();

  constructor(private readonly now: () => number = Date.now) {}

  private sweep(): void {
    const now = this.now();
    for (const map of [this.forms, this.spent, this.handles] as Map<string, Bindings>[]) {
      for (const [key, entry] of map) if (entry.expiresAtMs <= now) map.delete(key);
    }
  }

  /** Forms shown and neither submitted, cancelled nor expired; read only, so a count never drops an entry. */
  pendingCount(): number {
    const now = this.now();
    let count = 0;
    for (const entry of this.forms.values()) if (entry.expiresAtMs > now) count += 1;
    return count;
  }

  private bindingsOf(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string
  ): Bindings {
    return {
      principalKey: principalKeyOf(principal),
      conversationId,
      toolCallId,
      expiresAtMs: this.now() + APPROVAL_TTL_MS,
    };
  }

  issueForm(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    form: AskFormInput
  ): string {
    this.sweep();
    capped(this.forms, MAX_ENTRIES);
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    this.forms.set(keyOf(token), {
      ...this.bindingsOf(principal, conversationId, toolCallId),
      form,
    });
    return token;
  }

  private isBound(redeem: FormRedeem, entry: Bindings | undefined): entry is Bindings {
    return (
      entry !== undefined &&
      entry.principalKey === principalKeyOf(redeem.principal) &&
      entry.conversationId === redeem.conversationId &&
      entry.toolCallId === redeem.toolCallId
    );
  }

  renewForm(redeem: FormRedeem): 'held' | 'answered' | 'unknown' {
    this.sweep();
    const key = keyOf(redeem.formToken);
    const entry = this.forms.get(key);
    if (this.isBound(redeem, entry)) {
      this.forms.set(key, {
        ...(entry as PendingForm),
        expiresAtMs: this.now() + APPROVAL_TTL_MS,
      });
      return 'held';
    }
    return this.isBound(redeem, this.spent.get(key)) ? 'answered' : 'unknown';
  }

  redeemForm(redeem: FormRedeem): FormRedeemVerdict {
    this.sweep();
    const key = keyOf(redeem.formToken);
    const bound = (entry: Bindings | undefined): entry is Bindings => this.isBound(redeem, entry);
    const entry = this.forms.get(key);
    if (bound(entry)) {
      this.forms.delete(key);
      capped(this.spent, MAX_SPENT);
      const bindings = omitKey(entry as PendingForm, 'form');
      this.spent.set(key, { ...bindings, expiresAtMs: this.now() + APPROVAL_TTL_MS });
      return { ok: true, form: (entry as PendingForm).form };
    }
    if (bound(this.spent.get(key))) {
      return { ok: false, status: 409, code: AI_FORM_ANSWERED, message: FORM_ANSWERED };
    }
    return {
      ok: false,
      status: 404,
      code: AI_FORM_UNKNOWN,
      message: 'No form is pending for this token.',
    };
  }

  putSecret(binding: FormHandleBinding, value: string): string {
    this.sweep();
    capped(this.handles, MAX_ENTRIES);
    const handle = randomBytes(TOKEN_BYTES).toString('base64url');
    this.handles.set(keyOf(handle), {
      ...this.bindingsOf(binding.principal, binding.conversationId, binding.toolCallId),
      command: binding.command,
      field: binding.field,
      argvHash: maskedArgvHash(binding.argv),
      value,
    });
    return handle;
  }

  takeSecret(handle: string, binding: FormHandleBinding): SecretTake {
    this.sweep();
    const key = keyOf(handle);
    const entry = this.handles.get(key);
    if (
      entry === undefined ||
      entry.principalKey !== principalKeyOf(binding.principal) ||
      entry.conversationId !== binding.conversationId ||
      entry.toolCallId !== binding.toolCallId ||
      entry.command !== binding.command ||
      entry.field !== binding.field ||
      !timingSafeEqual(
        Buffer.from(maskedArgvHash(binding.argv), 'hex'),
        Buffer.from(entry.argvHash, 'hex')
      )
    ) {
      return SPENT;
    }
    this.handles.delete(key);
    return { ok: true, value: entry.value };
  }
}
