/**
 * `POST /v1/ai/list/check`: several lines that a person typed, pasted or took from a recipe are checked before the first
 * one runs (ai/typed-list.ts). No assistant has a part in it, so it works where none is set up. The page runs the lines
 * itself afterwards, one by one, each as if it was typed alone.
 */
import { AI_TYPED_LIST_MAX } from '@rediacc/shared/ai/change-list';
import { AI_SEALED_ROUTES } from '@rediacc/shared/ai/sealed-relay';
import { AiApprovalCommandSchema } from '@rediacc/shared/cli-contract/wire';
import type { Hono } from 'hono';
import { z } from 'zod';
import { checkTypedList } from '../ai/typed-list.js';
import type { FormRouteContext } from './ai-form-routes.js';
import { currentRunConfig } from './sliced-config.js';

export const AI_LIST_ROUTES = { listCheck: AI_SEALED_ROUTES.listCheck } as const;

const ListRequestSchema = z.strictObject({
  commands: z.array(AiApprovalCommandSchema).min(1).max(AI_TYPED_LIST_MAX),
});

export function registerListRoute(
  app: Hono,
  {
    deps,
    helpers,
    admit,
    refusal,
  }: Pick<FormRouteContext, 'deps' | 'helpers' | 'admit' | 'refusal'>
): void {
  app.post(AI_LIST_ROUTES.listCheck, async (c) => {
    try {
      const { principal, body, config } = await admit(c, ListRequestSchema);
      const scoped = currentRunConfig(helpers.requestScopedConfig(config) ?? config);
      const ctx = { principal, config: scoped, authorize: deps.authorize };
      const checked = await checkTypedList(ctx, body.commands);
      return c.json(checked, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
      return refusal(c, error);
    }
  });
}
