/**
 * The account routes an action request travels (PLAN-cli-approval-tap D2): raise one, then poll it with the poll
 * secret only this process holds. `ActionRequestServer` is the seam the tap flow and its tests use; the default
 * goes through the account client, so the request rides the same E2E tunnel and login token as every other call.
 */

import type {
  ActionRequestStatus,
  ActionRequestView,
  RaiseActionRequest,
  RaiseRelayedRequest,
} from '@rediacc/shared/approval';
import { accountServerFetch } from '../account/account-client.js';

export const ACTION_REQUESTS_PATH = '/account/api/v1/action-requests';

/** What a raise answers: the request as the approve page draws it, and that page's URL. */
export interface RaisedActionRequest {
  request: ActionRequestView;
  approveUrl: string;
}

/**
 * What a poll answers; `receipt` rides only the one redeem of an approved request, and beside it, for a raise that
 * named a `prfSealKey`, the PRF half the approve page sealed to that key and the approver's window in minutes.
 */
export interface ActionRequestPoll {
  status: ActionRequestStatus;
  receipt?: unknown;
  sealedPrfHalf?: unknown;
  windowMinutes?: unknown;
}

/** Takes an open request back, with the secret that polls it. */
export type WithdrawRequest = (id: string, pollSecret: string) => Promise<unknown>;

const withdraw: WithdrawRequest = (id, pollSecret) =>
  accountServerFetch(`${ACTION_REQUESTS_PATH}/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
    body: { pollSecret },
  });

export interface ActionRequestServer {
  raise(body: RaiseActionRequest): Promise<RaisedActionRequest>;
  poll(id: string, pollSecret: string): Promise<ActionRequestPoll>;
  withdraw: WithdrawRequest;
}

/** What rdc asks for a run that a command service carries out: it raises the request and looks at it, and redeems nothing. */
export interface RelayedRequestServer {
  raise(body: RaiseRelayedRequest): Promise<RaisedActionRequest>;
  read(id: string): Promise<{ status: ActionRequestStatus }>;
  withdraw: WithdrawRequest;
}

/** The account server's routes for it, through the account client. */
export function accountRelayedRequestServer(): RelayedRequestServer {
  return {
    raise: (body) =>
      accountServerFetch<RaisedActionRequest>(`${ACTION_REQUESTS_PATH}/relayed`, {
        method: 'POST',
        body,
      }),
    read: async (id) =>
      (
        await accountServerFetch<Pick<RaisedActionRequest, 'request'>>(
          `${ACTION_REQUESTS_PATH}/${encodeURIComponent(id)}`
        )
      ).request,
    withdraw,
  };
}

/** The account server's action-request routes, through the account client. */
export function accountActionRequestServer(): ActionRequestServer {
  return {
    raise: (body) =>
      accountServerFetch<RaisedActionRequest>(ACTION_REQUESTS_PATH, { method: 'POST', body }),
    poll: (id, pollSecret) =>
      accountServerFetch<ActionRequestPoll>(
        `${ACTION_REQUESTS_PATH}/${encodeURIComponent(id)}/poll`,
        { method: 'POST', body: { pollSecret } }
      ),
    withdraw,
  };
}
