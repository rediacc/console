/** Whether the executor route table (packages/shared/src/subscription/executor-account-routes.ts) lists a call the scan found. */
import { EXECUTOR_ACCOUNT_ROUTES } from '@rediacc/shared/subscription/executor-account-routes';
import { type AccountCall, DYN } from './account-calls.js';

/** Only a typed segment takes a dynamic one. A dynamic part right after a literal segment is a query built apart. */
function segmentMatches(written: string, listed: string): boolean {
  if (listed.startsWith(':')) return written !== '' && written.replaceAll(DYN, '') === '';
  return written === listed || written === `${listed}${DYN}`;
}

const routesOf = (call: AccountCall) =>
  EXECUTOR_ACCOUNT_ROUTES.filter((route) => {
    const written = call.inner.split('/');
    const listed = route.inner.split('/');
    return (
      (call.method === '*' || call.method === route.method) &&
      written.length === listed.length &&
      listed.every((segment, index) => segmentMatches(written[index] ?? '', segment))
    );
  });

export const isServed = (call: AccountCall): boolean =>
  routesOf(call).some((route) => call.query.every((name) => route.query.includes(name)));

/** The table lists the path, and not with this query. */
export const servedWithoutQuery = (call: AccountCall): boolean =>
  !isServed(call) && routesOf(call).length > 0;
