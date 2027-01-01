/**
 * Whether a person's browser can open an exposed editor yet (`rdc vscode expose`).
 *
 * The proxy of the server learns of the editor's address a few seconds after the editor has started, and orders a
 * certificate for it only then. Until both are there a browser gets a warning about the certificate, or "404 page not
 * found". So the command asks the address itself, and ends only when it answers as a browser needs it.
 */
import { request } from 'node:https';
import { checkServerIdentity } from 'node:tls';

/** What the address answers: it can be opened, or the one thing that is missing; `foreign` is not the address of this app. */
export type EditorAnswer = 'ready' | 'foreign' | 'certificate' | 'route' | 'editor' | 'unreachable';

/** A certificate over DNS takes one to two minutes. */
const READY_LIMIT_MS = 180_000;
/** An address that nothing answers from here is not asked for as long: another network may still reach it. */
const UNREACHABLE_LIMIT_MS = 30_000;
const ASK_EVERY_MS = 3_000;
const ASK_TIMEOUT_MS = 8_000;

/** What an answer of the proxy says. The gate refuses a request without a token, and that is the sign that it is there. */
export function editorAnswerOf(status: number): EditorAnswer {
  if (status === 404) return 'route';
  return status >= 500 ? 'editor' : 'ready';
}

/**
 * Asks once. The certificate has to be one for this name and of today. Who has issued it is not judged: a company can
 * use an authority of its own, which its browsers know and this process does not.
 */
export function askEditor(
  hostname: string,
  { now = Date.now, port = 443 }: { now?: () => number; port?: number } = {}
): Promise<EditorAnswer> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: hostname,
        port,
        servername: hostname,
        path: '/healthz',
        agent: false,
        rejectUnauthorized: false,
        timeout: ASK_TIMEOUT_MS,
      },
      (res) => {
        const cert = (res.socket as import('node:tls').TLSSocket).getPeerCertificate();
        res.resume();
        const isForName = checkServerIdentity(hostname, cert) === undefined;
        const isOver = Date.parse(cert.valid_to) < now();
        resolve(isForName && !isOver ? editorAnswerOf(res.statusCode ?? 0) : 'certificate');
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve('unreachable'));
    req.end();
  });
}

export interface EditorWait {
  ask?: (host: string) => Promise<EditorAnswer>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Told once for each thing that is waited for. */
  onWait?: (missing: EditorAnswer) => void;
}

/** Https, port 443 and the name of this app: the answer of a machine sends nobody elsewhere. */
const isAddressOf = (url: string, host: string): boolean =>
  URL.canParse(url) && new URL(url).origin === `https://${host}`;

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Asks until the address of an app, which `host` names, can be opened or the time is over, and says what the last answer was. */
export async function waitForEditor(
  url: string,
  host: string,
  wait: EditorWait = {}
): Promise<EditorAnswer> {
  const { ask = (one: string) => askEditor(one), sleep = pause, now = Date.now, onWait } = wait;
  if (!isAddressOf(url, host)) return 'foreign';
  const since = now();
  let wasReached = false;
  let told: EditorAnswer | undefined;
  for (;;) {
    const answer = await ask(host);
    if (answer === 'ready') return answer;
    wasReached ||= answer !== 'unreachable';
    const limit = wasReached ? READY_LIMIT_MS : UNREACHABLE_LIMIT_MS;
    if (now() - since + ASK_EVERY_MS > limit) return answer;
    if (answer !== told) onWait?.(answer);
    told = answer;
    await sleep(ASK_EVERY_MS);
  }
}
