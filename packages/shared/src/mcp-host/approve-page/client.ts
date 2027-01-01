/**
 * The page on which a person deletes an original that a connected AI asked about, as it runs in their browser. It is
 * bundled into bundle.generated.ts (scripts/generate-approve-page.ts) and served by the MCP host, which holds no portal
 * code: a portal page signs the challenges its server hands it, and this one signs only what it computed itself from what
 * it drew.
 *
 * What the person reads is bound that way: the repository comes from the command's own step, whose digest is computed here
 * again, and everything else from the facts the executor sealed. An answer of the account server that was changed on the
 * way is either refused here or signed as something the executor does not take.
 */
import { hashedStepDigest, isPlainStepValue, PLAIN_VALUE_KEY } from '../../advisory/step-digest.js';
import {
  askOf,
  type DeleteQuestion,
  deleteChallenge,
  deleteNameOf,
  newPageSigner,
} from '../../approval/delete-approval.js';

export interface PageConfig {
  /** The request's address on the account server, without a slash at the end. */
  api: string;
  texts: Readonly<Record<string, string>>;
  locale: string;
}

/** The browser's side, so that a test can stand in for it. */
export interface PageDeps {
  fetch: typeof fetch;
  getAssertion: (options: PublicKeyCredentialRequestOptions) => Promise<Credential | null>;
}

interface RequestView {
  status: string;
  stepDigest: string;
  step: Parameters<typeof hashedStepDigest>[0];
  matchCode: string;
  expiresAt: string;
  deletion: DeleteQuestion;
}

interface Target {
  /** `name:tag`, and the machine. */
  repo: string;
  machine: string;
  /** What the person types. */
  name: string;
}

class PageError extends Error {}

/** What the page says of a request that is over. */
const OVER: Readonly<Record<string, string>> = {
  expired: 'expired',
  consumed: 'wasApproved',
  declined: 'wasDeclined',
};

const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const base64url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

/** The one repository the step deletes; null for any other step, or one that carries more than that. */
export function targetOf(step: RequestView['step']): Target | null {
  if (step.pathKey !== 'repo delete') return null;
  const values = Object.values(step.positionals ?? {});
  if (Object.keys(step.params ?? {}).length > 0 || values.length !== 1) return null;
  const [value] = values;
  const ref = isPlainStepValue(value) ? value[PLAIN_VALUE_KEY] : undefined;
  if (typeof ref !== 'string') return null;
  const at = ref.lastIndexOf('@');
  const [repo, machine] = [ref.slice(0, at), ref.slice(at + 1)];
  const name = deleteNameOf(repo);
  return at > 0 && machine && repo.includes(':') && name ? { repo, machine, name } : null;
}

export async function runApprovePage(
  document: Document,
  { api, texts, locale }: PageConfig,
  deps: PageDeps
): Promise<void> {
  const main = document.querySelector('main') as HTMLElement;
  const t = (key: string, values: Record<string, string | number> = {}): string =>
    (texts[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_all, name: string) =>
      String(values[name] ?? '')
    );

  /** An element with its text; nothing here ever writes HTML. */
  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    set: Record<string, string> = {}
  ): HTMLElementTagNameMap[K] {
    const made = document.createElement(tag);
    made.textContent = text;
    for (const [name, value] of Object.entries(set)) made.setAttribute(name, value);
    return made;
  }
  const show = (...nodes: Node[]) => main.replaceChildren(...nodes);
  const ended = (key: string, state: string) =>
    show(el('p', t(key), { id: 'result', 'data-state': state, role: 'status' }));

  async function call<T>(path: string, body?: unknown): Promise<T> {
    const init: RequestInit = {
      credentials: 'omit',
      cache: 'no-store',
      ...(body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    };
    let response: Response;
    try {
      response = await deps.fetch(`${api}${path}`, init);
    } catch {
      throw new PageError(t('noAnswer'));
    }
    const answer = (await response.json().catch(() => ({}))) as T & { code?: string };
    if (response.ok) return answer;
    const { code = '' } = answer;
    const known: Record<string, string> = {
      ACTION_REQUEST_EXPIRED: 'expired',
      ACTION_REQUEST_DECIDED: 'decided',
      ACTION_REQUEST_NOT_FOUND: 'notFound',
      ACTION_REQUEST_TAP_REFUSED: 'tapRefused',
      DELETE_NOT_ALLOWED: 'notAllowed',
    };
    throw new PageError(t(Object.hasOwn(known, code) ? known[code] : 'failed'));
  }

  const date = (iso: string): string =>
    new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

  /** One line of the list, label and value. */
  const line = (label: string, value: string, id: string): Node[] => [
    el('dt', t(label)),
    el('dd', value, { id }),
  ];

  function drawn(view: RequestView, target: Target): Node[] {
    const { facts } = view.deletion;
    const list = el('dl');
    const copies = facts.copies.length > 0 ? facts.copies.join(', ') : t('noCopies');
    list.append(
      ...line('app', target.repo, 'repo'),
      ...line('machine', target.machine, 'machine'),
      ...line('copies', facts.copiesPartial ? `${copies} ${t('copiesPartial')}` : copies, 'copies'),
      ...line('code', view.matchCode, 'code')
    );
    const backup = facts.backup
      ? t('backupTested', { at: date(facts.backup.provenAt) })
      : t('backupUnknown');
    return [
      el('h1', t('title', { app: target.repo })),
      el('p', t('asked')),
      list,
      el('p', t('week', { days: facts.keptDays }), { id: 'week', class: 'warn' }),
      el('p', backup, { id: 'backup', class: facts.backup ? '' : 'warn' }),
      el('p', t('whoAsks'), { id: 'who-asks', class: 'quiet' }),
      el('p', t('ends', { at: date(view.expiresAt) }), { class: 'quiet' }),
    ];
  }

  /** The passkey's signature over the challenge computed from what is on the page. Answers how this page signs the name. */
  async function tap(view: RequestView): Promise<(name: string) => Promise<string>> {
    const issued = await call<{
      nonce: string;
      rpId: string;
      credential: { id: string; transports: AuthenticatorTransport[] };
    }>('/challenge', {});
    const { deletion, stepDigest } = view;
    const ask = await askOf(stepDigest, deletion);
    const { seal } = deletion;
    const { nonce } = issued;
    const { pageKey, sign } = await newPageSigner();
    const challenge = await deleteChallenge(ask, { seal, nonce, pageKey });
    const { id, transports } = issued.credential;
    let credential: PublicKeyCredential | null;
    try {
      credential = (await deps.getAssertion({
        challenge: bytesOf(challenge),
        rpId: issued.rpId,
        allowCredentials: [{ type: 'public-key', id: bytesOf(id), transports }],
        userVerification: 'required',
        timeout: 60_000,
      })) as PublicKeyCredential | null;
    } catch {
      throw new PageError(t('noTap'));
    }
    if (!credential) throw new PageError(t('noTap'));
    const { clientDataJSON, authenticatorData, signature } =
      credential.response as AuthenticatorAssertionResponse;
    const response = {
      clientDataJSON: base64url(clientDataJSON),
      authenticatorData: base64url(authenticatorData),
      signature: base64url(signature),
    };
    const assertion = { id: credential.id, type: 'public-key', response };
    await call('/tap', { nonce, assertion, pageKey });
    return (name) => sign(challenge, name);
  }

  const problem = el('p', '', { id: 'problem', role: 'alert' });
  /** Runs one step of the person's with every button off, and says what went wrong. */
  async function step(run: () => Promise<void>): Promise<void> {
    problem.textContent = '';
    const buttons = [...main.querySelectorAll('button')];
    for (const button of buttons) button.disabled = true;
    try {
      await run();
    } catch (error) {
      problem.textContent = error instanceof PageError ? error.message : t('failed');
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }
  const button = (key: string, id: string, run: () => Promise<void>) => {
    const made = el('button', t(key), { type: 'button', id });
    made.addEventListener('click', () => void step(run));
    return made;
  };
  const keep = () =>
    button('keep', 'keep', async () => {
      await call('/decline', {});
      ended('kept', 'declined');
    });

  /** After the yes: until the AI has used it, the person can take it back. */
  function approved(key: string): void {
    const takeBack = button('takeBack', 'take-back', async () => {
      await call('/decline', {});
      ended('kept', 'declined');
    });
    show(
      el('p', t(key), { id: 'result', 'data-state': 'approved', role: 'status' }),
      takeBack,
      problem
    );
  }

  /** The second step: the name, typed. */
  function askName(
    view: RequestView,
    target: Target,
    sign: (name: string) => Promise<string>
  ): void {
    const input = el('input', '', {
      id: 'name',
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      'aria-describedby': 'problem',
    });
    const form = el('form');
    const submit = el('button', t('delete'), { type: 'submit', id: 'delete', class: 'danger' });
    form.append(el('label', t('typeName', { name: target.name }), { for: 'name' }), input, submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void step(async () => {
        const name = input.value.trim();
        const signature = await sign(name);
        const answer = await call<{ status: string; triesLeft: number }>('/name', {
          name,
          signature,
        });
        if (answer.status === 'approved') approved('approved');
        else if (answer.status === 'declined') ended('tooManyNames', 'declined');
        else throw new PageError(t('wrongName', { count: answer.triesLeft }));
      });
    });
    const hurry = el('p', t('twoMinutes'), { id: 'hurry' });
    show(...drawn(view, target), hurry, form, keep(), problem);
    input.focus();
  }

  try {
    const view = await call<RequestView>('');
    if (view.status === 'tapped') {
      // Loaded again after the passkey: the key that signs the name went with the page that had it, so only a no is left.
      show(
        el('p', t('tapped'), { id: 'result', 'data-state': 'tapped', role: 'status' }),
        keep(),
        problem
      );
      return;
    }
    if (view.status === 'approved') {
      approved('wasApproved');
      return;
    }
    if (view.status !== 'pending') {
      ended(Object.hasOwn(OVER, view.status) ? OVER[view.status] : 'decided', view.status);
      return;
    }
    const target = targetOf(view.step);
    if (!target || (await hashedStepDigest(view.step)) !== view.stepDigest) {
      ended('mismatch', 'mismatch');
      return;
    }
    const confirm = button('confirm', 'confirm', async () => {
      askName(view, target, await tap(view));
    });
    confirm.className = 'danger';
    show(...drawn(view, target), confirm, keep(), problem);
  } catch (error) {
    show(
      el('p', error instanceof PageError ? error.message : t('failed'), {
        id: 'result',
        'data-state': 'error',
        role: 'alert',
      })
    );
  }
}
