/**
 * Lines that have to reach the person who typed the command, wherever its work runs. The background process has no output of its
 * own (`stdio: 'ignore'`), so inside one of its runs they go to the client, which prints them; anywhere else they are printed here.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { outputService } from './output.js';

export interface Notice {
  level: 'info' | 'warn';
  text: string;
  /** What tells two warnings of the same text apart. */
  key?: string;
}

const run = new AsyncLocalStorage<{ send: (notice: Notice) => void; said: Set<string> }>();

/** Run one command of a client, whose notices go to `send`. */
export function withNotices<T>(send: (notice: Notice) => void, work: () => T): T {
  return run.run({ send, said: new Set() }, work);
}

/** Say it to the person. */
export function notify(notice: Notice): void {
  const current = run.getStore();
  if (current) current.send(notice);
  else outputService[notice.level](notice.text);
}

const SAY_AGAIN_MS = 60_000;
const saidAt = new Map<string, number>();

/**
 * Warn once for one command, which can find the same thing more than once. Outside a client's run a command is a minute. `key`
 * tells two warnings of the same text apart, as those about two machines of one name.
 */
export function warnOnce(text: string, key = text): void {
  const current = run.getStore();
  if (current ? current.said.has(key) : Date.now() - (saidAt.get(key) ?? 0) < SAY_AGAIN_MS) return;
  if (current) current.said.add(key);
  else saidAt.set(key, Date.now());
  notify({ level: 'warn', text, key });
}

/** Print a notice that a run has sent: a warning once, since the command can have said it itself. */
export function hearNotice({ level, text, key }: Notice): void {
  if (level === 'warn') warnOnce(text, key);
  else notify({ level, text });
}
