/**
 * The executor account-route table (PLAN-executor-account-routes Design 1).
 *
 * A command served by `rdc serve --mode container` cannot reach the account
 * server through the sealed E2E tunnel: the proxy egress refuses the tunnel,
 * since its bearer is sealed and it re-dispatches to any route. Each account
 * call a served command makes is listed here instead, once, and the same table
 * is read in three places: the CLI's `accountServerFetch` refuses an unlisted
 * call before sending it, the proxy egress forwards only listed pairs (its own
 * literal copy, held equal to this one by a parity test, since the worker does
 * not import this package at runtime), and the account server's executor
 * router answers 404 for anything unlisted.
 *
 * An entry's `inner` path is relative to `/account/api/v1`, the path the CLI
 * route has today; the executor reaches it at
 * `/account/api/v1/proxy/account/<inner>`. A `:name` segment is typed and
 * matched by the pattern named in `EXECUTOR_SEGMENT_PATTERNS`. `query` is the
 * exact set of parameter names admitted, each at most once; an empty set admits
 * no query at all. `scope` is the API-token scope the CLI route requires, or
 * `null` where the CLI route names none: `POST backups/reconcile`, whose handler
 * checks `backup:read` (dry run) or `backup:manage` itself, the last group of the
 * table (see below), and `POST action-requests/:uuid/poll`, which the CLI route serves to the poll
 * secret alone (the executor router still authenticates the executor and the
 * principal on it, and admits only a request that principal raised).
 *
 * Beyond the hosted backup and licence calls, two account calls of served
 * commands that are not backup routes sit here: the approval tap of a gated
 * command (`POST action-requests`, then `POST action-requests/:uuid/poll`,
 * packages/cli/src/services/approval/action-request-client.ts), which the
 * principal approves on their own passkey, and the trusted machine identity
 * `machine provision` records over the path it created the machine on
 * (`POST configs/ssh/cli/identities/trusted`,
 * packages/cli/src/services/account/machine-identity.ts).
 *
 * The routes after those serve the rest of what the web console offers: the copy rules of a backup strategy, `rdc feedback`, the acceptance `legal terms`
 * shows, the public advisory feed, and the three forensics reads of a dispatch that carries a read ticket. All but the
 * copy rules name no scope, because their CLI routes take any API token (or, for the feed, none); the forensics reads are held by the ticket
 * and the agent read token, which the account server checks against the person the call names.
 *
 * `POST app-lookup` finds an app by its name for the chat; no command calls it and no CLI route has it. It takes the
 * scope that the licence of a new app takes, so a login that cannot make an app cannot search for one.
 * `POST app-lookup/sample` gets the makers' sample files for an image that was found so.
 * `POST app-summary-yes/take` uses up the yes that the person gave on their page to the summary of such an app.
 *
 * packages/cli/src/__tests__/console-account-routes.test.ts holds this table against the commands the console offers: a
 * call such a command can reach and this table does not list fails it.
 */
import type { ApiTokenScope } from './types.js';

/** The account server's API prefix, under which every `inner` path sits. */
export const ACCOUNT_API_PREFIX = '/account/api/v1';

/** The executor mount: an entry's executor path is this prefix, a slash, and its `inner` path. */
export const EXECUTOR_ACCOUNT_PREFIX = `${ACCOUNT_API_PREFIX}/proxy/account`;

/**
 * The typed path segments. Lineage and snapshot ids are the account server's
 * `identifierSchema` (private/account/src/dto/backup.dto.ts). The machine id is
 * what the CLI sends to the machine routes: `renet machine-id`'s 64 hex
 * characters (packages/cli/src/services/account/license-machine.ts), narrower
 * than the route's own 1-200 characters, so an id of another shape is refused
 * rather than forwarded. The repository GUID of the licence retire, the
 * action request id of the approval poll and the id of a background backup job
 * are lower-case UUIDs (the account server mints them with `crypto.randomUUID()`).
 * A store id is `backupStoreIdSchema` of the same dto file. The agent read token of a forensics read is two base64url
 * parts joined by a dot (`signState`, private/account/src/services/session.service.ts); the dot is what keeps the id of a
 * person's own investigation, a UUID, out.
 */
export const EXECUTOR_SEGMENT_PATTERNS = {
  lineage: /^[A-Za-z0-9-]{1,64}$/,
  snapshot: /^[A-Za-z0-9-]{1,64}$/,
  machine: /^[A-Fa-f0-9]{64}$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  store: /^[a-z0-9][a-z0-9-]{0,31}$/,
  agentRead: /^[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{1,128}$/,
} as const;

export type ExecutorSegmentType = keyof typeof EXECUTOR_SEGMENT_PATTERNS;

export type ExecutorRouteMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ExecutorAccountRoute {
  method: ExecutorRouteMethod;
  /** Path template under `/account/api/v1`, no leading slash; a `:name` segment is typed by `EXECUTOR_SEGMENT_PATTERNS`. */
  inner: string;
  /** The query parameter names admitted, each at most once; empty admits none. */
  query: readonly string[];
  /** The scope the CLI route requires, or null when the CLI route names none (reconcile checks it itself; the poll holds a secret). */
  scope: ApiTokenScope | null;
}

const NONE: readonly string[] = [];

export const EXECUTOR_ACCOUNT_ROUTES: readonly ExecutorAccountRoute[] = [
  { method: 'GET', inner: 'backups/usage', query: NONE, scope: 'backup:read' },
  { method: 'GET', inner: 'backups/status', query: NONE, scope: 'backup:read' },
  {
    method: 'GET',
    inner: 'backups/manifests',
    query: ['lineage', 'limit', 'before', 'includeDeleted'],
    scope: 'backup:read',
  },
  {
    method: 'GET',
    inner: 'backups/snapshots/resolve',
    query: [
      'lineage',
      'anchorSnapshotId',
      'anyStream',
      'storeId',
      'at',
      'needIndex',
      'includeDeleted',
    ],
    scope: 'backup:read',
  },
  { method: 'GET', inner: 'backups/retention', query: ['lineage'], scope: 'backup:read' },
  { method: 'POST', inner: 'backups/retention/preview', query: NONE, scope: 'backup:read' },
  { method: 'GET', inner: 'backups/jobs/:uuid', query: ['after'], scope: 'backup:read' },
  { method: 'GET', inner: 'backups/immutability', query: NONE, scope: 'backup:read' },
  {
    method: 'GET',
    inner: 'backups/stores/lineage/:lineage',
    query: NONE,
    scope: 'backup:read',
  },
  { method: 'POST', inner: 'backups/verify', query: NONE, scope: 'backup:read' },
  {
    method: 'POST',
    inner: 'backups/snapshots/:snapshot/verification',
    query: NONE,
    scope: 'backup:read',
  },
  {
    method: 'POST',
    inner: 'backups/snapshots/:snapshot/undelete',
    query: NONE,
    scope: 'backup:manage',
  },
  { method: 'POST', inner: 'backups/chunks/repair', query: NONE, scope: 'backup:manage' },
  { method: 'POST', inner: 'backups/expectations', query: NONE, scope: 'backup:manage' },
  { method: 'POST', inner: 'backups/reconcile', query: NONE, scope: null },
  {
    method: 'POST',
    inner: 'backups/lineages/:lineage/orphan',
    query: NONE,
    scope: 'backup:manage',
  },
  {
    method: 'POST',
    inner: 'backups/lineages/:lineage/orphan/cancel',
    query: NONE,
    scope: 'backup:manage',
  },
  { method: 'DELETE', inner: 'backups/lineages/:lineage', query: NONE, scope: 'backup:manage' },
  { method: 'GET', inner: 'licenses/report', query: NONE, scope: 'license:read' },
  {
    method: 'GET',
    inner: 'licenses/machines/:machine/new-work',
    query: ['repository'],
    scope: 'license:activate',
  },
  {
    method: 'POST',
    inner: 'licenses/machines/:machine/remove',
    query: NONE,
    scope: 'license:activate',
  },
  {
    method: 'POST',
    inner: 'licenses/machines/:machine/undo-removal',
    query: NONE,
    scope: 'license:activate',
  },
  {
    method: 'POST',
    inner: 'licenses/machines/:machine/extra',
    query: NONE,
    scope: 'license:activate',
  },
  { method: 'POST', inner: 'licenses/activate-repo', query: NONE, scope: 'license:activate' },
  {
    method: 'POST',
    inner: 'licenses/activate-repo-batch',
    query: NONE,
    scope: 'license:activate',
  },
  { method: 'POST', inner: 'licenses/repos/:uuid/retire', query: NONE, scope: 'license:activate' },
  { method: 'POST', inner: 'action-requests', query: NONE, scope: 'config:enroll' },
  { method: 'POST', inner: 'action-requests/:uuid/poll', query: NONE, scope: null },
  {
    method: 'POST',
    inner: 'configs/ssh/cli/identities/trusted',
    query: NONE,
    scope: 'config:enroll',
  },
  // The copies to another store that a backup strategy declares. Its rule about old backups is not here: a served request never sets one (packages/cli/src/commands/backup-strategy-guard.ts).
  // The list of the stores: `backup store key set` names one of them.
  { method: 'GET', inner: 'backups/stores', query: NONE, scope: 'backup:read' },
  { method: 'GET', inner: 'backups/stores/replication', query: NONE, scope: 'backup:read' },
  {
    method: 'PUT',
    inner: 'backups/stores/:store/replication',
    query: NONE,
    scope: 'backup:manage',
  },
  {
    method: 'DELETE',
    inner: 'backups/stores/:store/replication',
    query: ['lineage'],
    scope: 'backup:manage',
  },
  { method: 'GET', inner: 'feedback', query: ['status'], scope: null },
  { method: 'POST', inner: 'feedback', query: NONE, scope: null },
  { method: 'POST', inner: 'app-lookup', query: NONE, scope: 'license:activate' },
  { method: 'POST', inner: 'app-lookup/sample', query: NONE, scope: 'license:activate' },
  { method: 'POST', inner: 'app-summary-yes/take', query: NONE, scope: 'license:activate' },
  { method: 'GET', inner: 'terms/status', query: NONE, scope: null },
  { method: 'GET', inner: 'advisories/feed', query: ['since'], scope: null },
  { method: 'POST', inner: 'console/forensics/agent-investigations', query: NONE, scope: null },
  {
    method: 'GET',
    inner: 'console/forensics/investigations/:agentRead/timeline',
    query: ['from', 'to', 'sort', 'limit', 'cursor'],
    scope: null,
  },
  {
    method: 'GET',
    inner: 'console/forensics/investigations/:agentRead/incidents',
    query: NONE,
    scope: null,
  },
];

/** The executor path of an inner path: `/account/api/v1/proxy/account/<inner>`. */
export function executorAccountPath(inner: string): string {
  return `${EXECUTOR_ACCOUNT_PREFIX}/${inner.replace(/^\//, '')}`;
}

function segmentMatches(template: string, actual: string): boolean {
  if (!template.startsWith(':')) return template === actual;
  const type = template.slice(1);
  if (!Object.hasOwn(EXECUTOR_SEGMENT_PATTERNS, type)) return false;
  return EXECUTOR_SEGMENT_PATTERNS[type as ExecutorSegmentType].test(actual);
}

function pathMatches(template: string, path: string): boolean {
  const want = template.split('/');
  const got = path.split('/');
  if (want.length !== got.length) return false;
  return want.every((segment, index) => segmentMatches(segment, got[index] ?? ''));
}

/** Every query name is in the admitted set and none repeats. */
function queryAdmitted(admitted: readonly string[], params: URLSearchParams): boolean {
  const seen = new Set<string>();
  for (const name of params.keys()) {
    if (!admitted.includes(name) || seen.has(name)) return false;
    seen.add(name);
  }
  return true;
}

/**
 * The table entry a call matches, or undefined. `path` is the inner path,
 * relative to `/account/api/v1` (one leading slash is tolerated), with no query
 * string and no trailing slash; `searchParams` is the call's query. A path that
 * carries `?`, an empty segment, a segment outside its pattern, a query name
 * outside the entry's set or a repeated name matches nothing.
 */
export function matchExecutorRoute(
  method: string,
  path: string,
  searchParams?: URLSearchParams | string
): ExecutorAccountRoute | undefined {
  const inner = path.startsWith('/') ? path.slice(1) : path;
  if (inner.includes('?') || inner.includes('#')) return undefined;
  const params =
    searchParams instanceof URLSearchParams
      ? searchParams
      : new URLSearchParams(searchParams ?? '');
  const verb = method.toUpperCase();
  return EXECUTOR_ACCOUNT_ROUTES.find(
    (route) =>
      route.method === verb && pathMatches(route.inner, inner) && queryAdmitted(route.query, params)
  );
}
