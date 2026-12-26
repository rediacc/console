/**
 * A call whose caller hung up before its answer began, or before the first event of its stream (`AiEgress`, ai-egress.ts).
 *
 * The provider may have begun, and nothing says that it charges nothing then: its pages do not name the case, and the
 * gateway's log takes a cost from the tokens of an answer, which a call cut before its answer has none of. So the call
 * is not cut at once. It runs on until the provider reports its usage, which a Messages stream does in its first event,
 * and is cut there. Without a usage in time `AiEgress` books the input part; for a call without any answer the
 * nightly check gives that back when the gateway's log knows no such call (ai-reconcile.service.ts `provenCost`).
 */

/**
 * How long the answer is waited for after the caller has gone, in milliseconds. A Worker lives for 30 seconds more
 * (https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil, read 2026-12-25), and the booking needs its part of them.
 */
export const GONE_WAIT_MS = 20_000;

/** Resolves to `gone` once `signal` is aborted. */
export function goneOf(signal: AbortSignal): Promise<'gone'> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve('gone');
    signal.addEventListener('abort', () => resolve('gone'), { once: true });
  });
}

/** Resolves to `late` after `ms`; `stop` ends the wait. */
export function lateAfter(ms: number): { late: Promise<'late'>; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => resolve('late'), ms);
  });
  return { late, stop: () => clearTimeout(timer) };
}
