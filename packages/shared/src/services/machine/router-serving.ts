/** A router that is set up and does not serve: nobody reaches a site of the machine, whatever its apps do. */

import type { ListResult } from '../../renet-contract/data/list-types.generated.js';
import { type HealthCheckContext, issue } from './health-context.js';

/**
 * The sentence of the machine. Its end can be a line of a log. Absent while the router serves, right after its start, when nobody has set
 * one up or a person has stopped it, and from an older renet.
 */
export const routerNotServingOf = (listResult: ListResult): string | undefined =>
  listResult.router_not_serving_text;

/** Every site of the machine is down, so it is an error. It has no fix, because the reason decides what to do. */
export function checkRouterServes(listResult: ListResult, ctx: HealthCheckContext): void {
  const text = routerNotServingOf(listResult);
  if (text) issue(ctx, 2, text, { code: 'router.not-serving', subject: 'router' });
}
