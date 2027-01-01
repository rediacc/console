/** A form for a new backup strategy never sends somebody on the Free plan to a store that the plan does not have. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { getPlanLimits } from '@rediacc/shared/subscription';
import { expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { type AiFormToolContext, checkAskForm } from '../form-tool.js';

const ctx = {
  principal: {
    orgId: 'o',
    teamId: null,
    userId: 'u',
    userEmail: 'u@example.com',
    orgRole: 'owner',
  },
  config: { version: 1, resources: { machines: { m1: { ip: '192.0.2.1', user: 'u' } } } },
  agentGrant: { allowGrandRepos: false, allowClusterOps: false },
  authorize: () => Promise.resolve({ outcome: 'allow' }),
} as unknown as AiFormToolContext & { principal: SessionPrincipal; config: RdcConfig };

const hintFor = async (values: Record<string, string>): Promise<string> =>
  JSON.stringify(
    await checkAskForm(ctx, {
      title: 'Backup',
      commands: [
        { pathKey: 'backup strategy set', values: { strategy: 'nightly', ...values } },
        { pathKey: 'backup schedule', values: { machine: 'm1' } },
      ],
    })
  );

// The executor does not know the plan (form-tool.ts), so the hint is the same for everybody and names the tool that shows it.
it('says that the store depends on the plan, how to see it, and what to do without it', async () => {
  expect(getPlanLimits('COMMUNITY').storageQuotaBytes).toBe(0);
  const hint = await hintFor({ cron: '0 3 * * *' });
  expect(hint).toContain('needs destination');
  expect(hint).toMatch(/Free plan does not have/);
  expect(hint).toMatch(/own S3 or R2 store/);
  const named = /call (\w+) first/.exec(hint)?.[1];
  expect(listProxyTools().map(({ name }) => name)).toContain(named);
});

it('says nothing of stores when the destination is there', async () => {
  const hint = await hintFor({ cron: '0 3 * * *', destination: 'hosted' });
  expect(hint).not.toContain('Free plan');
});
