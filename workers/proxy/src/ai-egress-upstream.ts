/**
 * Where a metered AI call leaves for, and how it signs in there (`AiEgress`, ai-egress.ts). A price
 * row names its endpoint: `compat` is the gateway's own host, `rest` the Cloudflare REST API, which
 * takes the same gateway-scoped token (AI Gateway Run) as a bearer and the gateway by header
 * (https://developers.cloudflare.com/ai-gateway/usage/rest-api/, read 2026-12-23).
 */

import {
  type AiPriceRow,
  PRICE_TABLE_VERSION,
} from '../../../packages/shared/src/ai-credits/index.js';
import { WK_CF_API_BASE } from '../../../packages/shared/src/config/well-known.generated.js';

type Endpoint = AiPriceRow['endpoint'];

/** The region's gateway and the Worker secret that opens it. */
interface Gateway {
  accountId: string;
  gatewayId: string;
  token: string;
}

/** The ids of one call, for the gateway log the reconcile reads. */
interface CallIds {
  orgId: string;
  userId: string;
  conversationId: string;
  reservationId: string;
}

/** The chat completions URL of `endpoint`. */
export function gatewayUrl(
  endpoint: Endpoint,
  { accountId, gatewayId }: Pick<Gateway, 'accountId' | 'gatewayId'>
): string {
  const account = encodeURIComponent(accountId);
  return endpoint === 'rest'
    ? `${WK_CF_API_BASE}/accounts/${account}/ai/v1/chat/completions`
    : `https://gateway.ai.cloudflare.com/v1/${account}/${encodeURIComponent(gatewayId)}/compat/chat/completions`;
}

/** The `cf-aig-metadata` value of D7: five entries, the join key of the reconcile. */
function aiMetadata(ids: CallIds): string {
  return JSON.stringify({
    org_id: ids.orgId,
    user_id: ids.userId,
    conversation_id: ids.conversationId,
    reservation_id: ids.reservationId,
    price_version: PRICE_TABLE_VERSION,
  });
}

/** Every header the call carries; none of the container's own go along. */
export function gatewayHeaders(
  endpoint: Endpoint,
  { gatewayId, token }: Gateway,
  ids: CallIds
): Record<string, string> {
  return {
    'content-type': 'application/json',
    ...(endpoint === 'rest'
      ? { authorization: `Bearer ${token}`, 'cf-aig-gateway-id': gatewayId }
      : { 'cf-aig-authorization': `Bearer ${token}` }),
    'cf-aig-metadata': aiMetadata(ids),
    // R22: metadata-only gateway logs, so no prompt or completion body is stored.
    'cf-aig-collect-log-payload': 'false',
  };
}
