/**
 * The nightly clean-up of the AI gateways' logs: a cron of the `ai-costs` Workers (ai-costs.ts), which nobody can call.
 *
 * TWO TOKENS THAT NEVER MEET. A company reaches the Worker's entrypoint, and that one knows the token that reads. This module
 * knows the one that deletes, AI_LOG_CLEANUP_TOKEN, and uses no other. Its right, AI Gateway Write, can also change budgets, so
 * it is a token of its own that can be withdrawn alone. Without it the clean-up reports red and the companies go on reading.
 *
 * WHO CLEANS WHAT. A Worker cleans the gateway of its region. One of them (AI_LOG_KNOWN_GATEWAYS names the gateways of our config
 * there and is empty elsewhere) also looks at the rest of the account:
 *
 * - `default` is where Cloudflare puts a call that names no gateway, past our budgets. An entry there is red, night after night,
 *   until somebody found the caller and cleared it (docs/agent-reference/cloudflare-spend.md).
 * - A gateway our config does not know was made by hand. It is red while it exists.
 *
 * Both are cleaned by the same rule, so that what we promise holds for them too.
 *
 * WHO HEARS OF IT. ops-health, as `cron-<region>-ai-logs`, by the account Workers' own heartbeat, which turns red by itself when
 * two days pass without a report. A clean-up nobody would hear of does not start.
 */

import {
  type HeartbeatEnv,
  heartbeatConfigured,
  postCronHeartbeat,
} from '../../../private/account/src/services/cron-heartbeat.js';
import { AiGateways, LogError, type Sleep } from './ai-gateway-log';
import { DAY_MS, KEEP_DAYS } from './ai-log-days';

/** Where Cloudflare puts a call that names no gateway. */
const UNNAMED = 'default';
const DETAIL_MAX = 500;

export interface CleanUpEnv extends HeartbeatEnv {
  /** Secret: a Cloudflare token that deletes AI Gateway logs. */
  AI_LOG_CLEANUP_TOKEN?: string;
  AI_GATEWAY_ACCOUNT_ID?: string;
  /** Var: the gateway of this region. */
  AI_GATEWAY_ID?: string;
  /** Var: every gateway of our config, by commas, on the one Worker that watches the account. */
  AI_LOG_KNOWN_GATEWAYS?: string;
}

class Night {
  readonly wrong: string[] = [];
  deleted = 0;

  constructor(
    private readonly gateways: AiGateways,
    private readonly limit: string
  ) {}

  /** One failure stops no other step. */
  private async step(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const said = error instanceof LogError ? error.message : 'unexpected error';
      this.wrong.push(`${what}: ${said}`);
    }
  }

  clean(gateway: string): Promise<void> {
    return this.step(gateway, async () => {
      this.deleted += await this.gateways.log(gateway, this.limit).clean();
    });
  }

  /** Whatever is in the account beside the gateways of our config. */
  watch(known: string[]): Promise<void> {
    return this.step('watch', async () => {
      const names = await this.gateways.names();
      const missing = known.filter((name) => !names.includes(name));
      if (missing.length > 0) this.wrong.push(`Cloudflare lists no gateway ${missing.join(', ')}`);
      for (const name of names.filter((one) => !known.includes(one))) await this.stranger(name);
    });
  }

  private async stranger(name: string): Promise<void> {
    await this.step(name, async () => {
      const log = this.gateways.log(name, this.limit);
      const [old, kept] = [await log.old(), await log.kept()];
      const entries = old.entries + kept.entries;
      const held = `${entries} entries, the newest of ${kept.first ?? (await log.newestOld())}`;
      if (name !== UNNAMED) {
        this.wrong.push(`${name} is not in our config${entries > 0 ? ` and has ${held}` : ''}`);
      } else if (entries > 0) {
        this.wrong.push(`${name} has ${held}: a call of ours names no gateway`);
      }
    });
    await this.clean(name);
  }
}

/** One night. Resolves in every case; what went wrong is in the report and in the Worker's own log. */
export async function cleanUp(env: CleanUpEnv, sleep?: Sleep): Promise<void> {
  if (!heartbeatConfigured(env)) {
    console.error('ai-log-cleanup: nobody would hear of this run, so nothing was asked or deleted');
    return;
  }
  const { AI_LOG_CLEANUP_TOKEN: token, AI_GATEWAY_ACCOUNT_ID: account, AI_GATEWAY_ID } = env;
  if (!(token && account && AI_GATEWAY_ID)) {
    await report(env, ['the token that deletes, or a setting, is missing; nothing is deleted'], 0);
    return;
  }
  const limit = new Date(Date.now() - KEEP_DAYS * DAY_MS).toISOString();
  const night = new Night(new AiGateways(account, token, sleep), limit);
  await night.clean(AI_GATEWAY_ID);
  const known = (env.AI_LOG_KNOWN_GATEWAYS ?? '').split(',').filter(Boolean);
  if (known.length > 0) await night.watch(known);
  await report(env, night.wrong, night.deleted);
}

async function report(env: CleanUpEnv, wrong: string[], deleted: number): Promise<void> {
  const done = `${deleted} entries older than ${KEEP_DAYS} days deleted`;
  const detail = [...wrong, done].join('; ').slice(0, DETAIL_MAX);
  if (wrong.length > 0) console.error(`ai-log-cleanup: ${wrong.join('; ')}`);
  const taken = await postCronHeartbeat(env, 'ai-logs', wrong.length > 0 ? 'red' : 'green', detail);
  if (!taken) console.error('ai-log-cleanup: ops-health did not take the report');
}
