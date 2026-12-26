/**
 * The principal a served command acts for.
 *
 * Inside `rdc serve --mode container` the bearer is a placeholder the proxy egress swaps for the issued executor token, and the egress refuses the sealed tunnel (it cannot see the inner route). `accountServerFetch` reads this store: inside a dispatch it sends each call of the executor route table plain to `/account/api/v1/proxy/account/<inner>`, naming the caller's own token id in `X-Rediacc-On-Behalf-Of` (PLAN-executor-account-routes Design 7). A daemon on a customer's own server names its caller on the same routes, but reaches the server itself, so its calls stay in the tunnel (`sealed`), and what the table does not list stays the daemon's own (`unlistedIsOwn`). Outside a dispatch every call is the tunnel, unchanged. This module holds only the store, so account-client.ts can read it without an import cycle.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/** `tokenId` is absent when the introspected principal carried none. */
export interface ExecutorPrincipal {
  tokenId: string | undefined;
  /** The caller is an AI agent. */
  agent?: boolean;
  /** The executor reaches the account server itself (a daemon), so the call and its bearer go through the sealed tunnel. */
  sealed?: boolean;
  /** A daemon runs on the config it is enrolled with, so calls outside the route table (the config store) stay its own. */
  unlistedIsOwn?: boolean;
}

const storage = new AsyncLocalStorage<ExecutorPrincipal>();

/** Run `fn` as a dispatch acting for `principal`. */
export function withExecutorPrincipal<T>(principal: ExecutorPrincipal, fn: () => T): T {
  return storage.run(principal, fn);
}

/** True inside a dispatch whose every account call must name its caller. */
export function inContainerDispatch(): boolean {
  const principal = storage.getStore();
  return principal !== undefined && principal.unlistedIsOwn !== true;
}

/** The principal of the current dispatch, or undefined outside one. */
export function currentExecutorPrincipal(): ExecutorPrincipal | undefined {
  return storage.getStore();
}
