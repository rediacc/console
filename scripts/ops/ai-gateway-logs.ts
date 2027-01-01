#!/usr/bin/env -S npx tsx
/**
 * Counts, and with --delete deletes, entries of our AI gateways' logs by hand. The nightly clean-up is a Worker
 * (workers/proxy/src/ai-log-cleanup.ts); both use the same code (workers/proxy/src/ai-gateway-log.ts).
 *
 *   PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile ai-gateway-logs -- \
 *     npx tsx scripts/ops/ai-gateway-logs.ts [--gateway <id>] [--days <n>] [--delete]
 *
 * Without --gateway it goes through every gateway Cloudflare lists. --delete needs --gateway. A gateway of our config
 * keeps at least two weeks, which the check of the costs reads; any other, `default` above all, can be cleared with
 * --days 0 once the caller is found. Nothing is reported to ops-health: that is the Worker's.
 *
 * The token comes from CF_JOB_TOKEN and is never printed. Exit codes: 0 done, 1 something failed, 2 wrong arguments.
 */

import { parseArgs } from 'node:util';
import config from '../../.ci/config/ai-gateway.json' with { type: 'json' };
import { AiGateways, LogError, limitFor } from '../../workers/proxy/src/ai-gateway-log';
import { KEEP_DAYS } from '../../workers/proxy/src/ai-log-days';

/** The account of our gateways, as `AI_GATEWAY_ACCOUNT_ID` in rediacc_ci.deploy.proxy_configs. */
const ACCOUNT_ID = 'fa51e4a18d553c30e1633288e9733d04';
const say = (line: string) => process.stdout.write(`${line}\n`);

async function one(gateways: AiGateways, gateway: string, days: number, erase: boolean) {
  const limit = limitFor(gateway, days, Object.keys(config.gateways), Date.now());
  const log = gateways.log(gateway, limit);
  const [old, newest, kept] = [await log.old(), await log.newestOld(), await log.kept()];
  const all = `${old.entries} of ${old.entries + kept.entries}`;
  if (old.entries === 0) return say(`NOTHING ${gateway} ${all}`);
  const span = `${gateway} ${all}, from ${old.first} to ${newest}`;
  if (!erase) return say(`WOULD DELETE ${span}`);
  await log.clean();
  say(`DELETED ${span}`);
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      gateway: { type: 'string' },
      days: { type: 'string', default: String(KEEP_DAYS) },
      delete: { type: 'boolean', default: false },
    },
  });
  const token = process.env.CF_JOB_TOKEN;
  if (!token)
    throw new TypeError('CF_JOB_TOKEN is not set; run it under the profile ai-gateway-logs');
  if (values.delete && !values.gateway) throw new TypeError('--delete needs --gateway');
  const gateways = new AiGateways(ACCOUNT_ID, token);
  const listed = await gateways.names();
  if (values.gateway && !listed.includes(values.gateway)) {
    throw new LogError(`Cloudflare lists no gateway ${values.gateway}`);
  }
  let failed = 0;
  for (const gateway of values.gateway ? [values.gateway] : listed) {
    try {
      await one(gateways, gateway, Number(values.days), values.delete);
    } catch (error) {
      failed++;
      process.stderr.write(`${gateway}: ${error instanceof Error ? error.message : 'failed'}\n`);
    }
  }
  return failed > 0 ? 1 : 0;
}

main().then(
  (rc) => process.exit(rc),
  (error: unknown) => {
    process.stderr.write(`ai-gateway-logs: ${error instanceof Error ? error.message : 'failed'}\n`);
    process.exit(error instanceof TypeError ? 2 : 1);
  }
);
