/**
 * Where a metered AI call leaves for, how it signs in there, and what it may ask for (`AiEgress`,
 * ai-egress.ts). A price row names its endpoint: `compat` is the gateway's own host, `messages` the
 * Cloudflare REST API's `/ai/v1/messages`, which takes the same gateway-scoped token (AI Gateway Run)
 * as a bearer and the gateway by header
 * (https://developers.cloudflare.com/ai-gateway/usage/rest-api/, read 2026-12-23).
 */

import {
  type AiPriceRow,
  PRICE_TABLE_VERSION,
} from '../../../packages/shared/src/ai-credits/index.js';
import { WK_CF_API_BASE } from '../../../packages/shared/src/config/well-known.generated.js';
import { isRecord } from './ai-egress-answer';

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

/** The URL of `endpoint`. */
export function gatewayUrl(
  endpoint: Endpoint,
  { accountId, gatewayId }: Pick<Gateway, 'accountId' | 'gatewayId'>
): string {
  const account = encodeURIComponent(accountId);
  return endpoint === 'messages'
    ? `${WK_CF_API_BASE}/accounts/${account}/ai/v1/messages`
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

/** The Messages features a price row covers. Anything else can cost more than the row charges: fast mode, US-only inference, a fallback to another model, a provider's own web search. */
const SOLD_FIELDS: ReadonlySet<string> = new Set([
  'model',
  'max_tokens',
  'messages',
  'system',
  'tools',
  'tool_choice',
  'stream',
  'stop_sequences',
  'metadata',
  'thinking',
  'output_config',
  'cache_control',
]);

/** Whether each cache marker of `blocks`, and of the blocks a tool result holds, is the five-minute one, the only write the table sells. */
function shortCached(blocks: unknown): boolean {
  if (!Array.isArray(blocks)) return true;
  return blocks.every((block) => {
    if (!isRecord(block)) return true;
    const marker = block.cache_control;
    const short = !isRecord(marker) || marker.ttl === undefined || marker.ttl === '5m';
    return short && shortCached(block.content);
  });
}

/** Whether a Messages body asks only for what its price row covers. */
export function soldMessagesCall(body: Record<string, unknown>): boolean {
  const { tools, system, messages } = body;
  return (
    Object.keys(body).every((field) => SOLD_FIELDS.has(field)) &&
    // A tool the provider runs names a `type` of its own and is billed per use.
    (!Array.isArray(tools) ||
      tools.every((t) => isRecord(t) && (t.type === undefined || t.type === 'custom'))) &&
    [[body], tools, system, messages].every(shortCached)
  );
}

/** The Anthropic betas a call may use: the one the SDK sends with every call to a model that ties thinking to its conversation. */
const ALLOWED_BETAS: ReadonlySet<string> = new Set(['thinking-binding-controls-2026-08-01']);

/** The two Anthropic protocol headers of the container's request, checked; every other one stays behind. */
function anthropicHeaders(from: Headers): Record<string, string> {
  const version = from.get('anthropic-version') ?? '';
  const betas = (from.get('anthropic-beta') ?? '')
    .split(',')
    .map((beta) => beta.trim())
    .filter((beta) => ALLOWED_BETAS.has(beta));
  return {
    ...(/^\d{4}-\d{2}-\d{2}$/.test(version) ? { 'anthropic-version': version } : {}),
    ...(betas.length > 0 ? { 'anthropic-beta': betas.join(',') } : {}),
  };
}

/** How a call signs in at `endpoint`, with the protocol headers its format needs. */
function endpointHeaders(
  endpoint: Endpoint,
  { gatewayId, token }: Gateway,
  from: Headers
): Record<string, string> {
  if (endpoint === 'compat') return { 'cf-aig-authorization': `Bearer ${token}` };
  return {
    authorization: `Bearer ${token}`,
    'cf-aig-gateway-id': gatewayId,
    // Prompt cache and thinking blocks belong to one provider, so a call never moves to another one.
    'cf-aig-allowed-providers': 'anthropic',
    ...anthropicHeaders(from),
  };
}

/** Every header the call carries; of the container's own (`from`), only the checked protocol headers. */
export function gatewayHeaders(
  endpoint: Endpoint,
  gateway: Gateway,
  ids: CallIds,
  from: Headers
): Record<string, string> {
  return {
    'content-type': 'application/json',
    ...endpointHeaders(endpoint, gateway, from),
    'cf-aig-metadata': aiMetadata(ids),
    // R22: metadata-only gateway logs, so no prompt or completion body is stored.
    'cf-aig-collect-log-payload': 'false',
  };
}
