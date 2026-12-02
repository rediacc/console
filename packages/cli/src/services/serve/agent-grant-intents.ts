/**
 * An agent grant call's config change, sealed and handed to the account server for a person to approve
 * (PLAN-config-unlock-security Design E4, E7).
 *
 * A grant holds leaf keys and never a content key, so its run cannot push: the change leaves the run as write intents.
 * They never leave the executor in clear. They are sealed under the grant's intent key (shared config-crypto
 * agent-intents.ts `sealAgentIntents`, bound to the grant, its config, the content-key version and the call's request
 * id) and posted to `POST /agent-grant-intents` with the executor's proxy:exec token and the auth tag the agent's
 * secret derives, where they wait for the grant's person to open, approve and push them from the portal. A grant whose
 * slice carries no intent key cannot have its change saved at all, so the change is dropped and the call says so.
 */

import { deriveAuthTag, sealAgentIntents } from '@rediacc/shared/config-crypto';
import { type WriteIntents } from '@rediacc/shared/config-slices';
import { describeFetchError } from './account-fetch.js';
import type { AgentGrantSessions } from './agent-grant-session.js';
import { parseSecret } from './agent-grant-wire.js';

/** What became of a call's config change; `note` is the sentence the call's result carries. */
export type AgentIntentsOutcome =
  | { state: 'pending'; note: string }
  | { state: 'dropped'; note: string };

const API = '/account/api/v1';

/** Seal a call's write intents under the grant's intent key and post them; never throws. */
export async function postAgentGrantIntents(
  sessions: AgentGrantSessions,
  call: { grantId: string; secret: string; requestId: string },
  intents: WriteIntents
): Promise<AgentIntentsOutcome> {
  const context = sessions.intentContext(call.grantId);
  if (!context?.intentKey) {
    return {
      state: 'dropped',
      note: 'This call changed the config, and the change was not saved: this agent grant carries no key to seal a change for approval. Create the grant again to let its changes wait for approval.',
    };
  }
  const bytes = parseSecret(call.secret);
  if (!bytes)
    return {
      state: 'dropped',
      note: 'The config change was not saved: the grant secret is malformed.',
    };
  try {
    const sealed = await sealAgentIntents(context.intentKey, intents, {
      grantId: call.grantId,
      storeId: context.storeId,
      configId: context.configId,
      teamId: context.teamId,
      configKeyVersion: context.configKeyVersion,
      requestId: call.requestId,
    });
    const client = sessions.accountClient();
    const response = await client.fetch(
      `${client.accountUrl.replace(/\/+$/, '')}${API}/agent-grant-intents`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${client.executorToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          grantId: call.grantId,
          authTag: await deriveAuthTag(bytes),
          requestId: call.requestId,
          sealed,
          baseVersion: intents.baseVersion,
        }),
      }
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
      const code = typeof body?.code === 'string' ? ` (${body.code})` : '';
      return {
        state: 'dropped',
        note: `This call changed the config, and the account server refused to keep the change for approval: HTTP ${response.status}${code}. Nothing was saved.`,
      };
    }
    return {
      state: 'pending',
      note: 'This call changed the config. The change is sealed and waits for the grant owner to approve it in the portal; nothing is saved until then.',
    };
  } catch (error) {
    return {
      state: 'dropped',
      note: `This call changed the config, and the change could not be handed over for approval: ${describeFetchError(error)}. Nothing was saved.`,
    };
  } finally {
    bytes.fill(0);
  }
}
