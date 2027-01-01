/**
 * The executor account routes the egress admits (egress.ts), in a file of their own for the size budget.
 */

/** One executor account route: the method, the full path pattern under `/account/api/v1/proxy/account/`, and the exact query names admitted (each at most once; empty admits no query). */
interface ExecutorAccountPair {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  pattern: RegExp;
  query: readonly string[];
}

const NO_QUERY: readonly string[] = [];

/**
 * The executor account routes, classed `bearer`: a literal copy of `EXECUTOR_ACCOUNT_ROUTES` (packages/shared/src/subscription/executor-account-routes.ts), entry for entry and in its order. Typed segments: a lineage or snapshot id is the account `identifierSchema` `[A-Za-z0-9-]{1,64}`; a machine id is the 64 hex characters of `renet machine-id`, the only shape the CLI sends (the account route itself takes 1-200 characters, so another shape is refused here rather than forwarded); a repository GUID, an action request id and a backup job id are lower-case UUIDs; a store id is the account `backupStoreIdSchema`; an agent read token is two base64url parts joined by a dot, which the id of a person's own investigation is not.
 */
export const EXECUTOR_ACCOUNT_PAIRS: readonly ExecutorAccountPair[] = [
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/usage$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/status$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/manifests$/,
    query: ['lineage', 'limit', 'before', 'includeDeleted'],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/resolve$/,
    query: [
      'lineage',
      'anchorSnapshotId',
      'anyStream',
      'storeId',
      'at',
      'needIndex',
      'includeDeleted',
    ],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/retention$/,
    query: ['lineage'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/retention\/preview$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/jobs\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    query: ['after'],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/immutability$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/stores\/lineage\/[A-Za-z0-9-]{1,64}$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/verify$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/[A-Za-z0-9-]{1,64}\/verification$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/[A-Za-z0-9-]{1,64}\/undelete$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/chunks\/repair$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/expectations$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/reconcile$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/lineages\/[A-Za-z0-9-]{1,64}\/orphan$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/lineages\/[A-Za-z0-9-]{1,64}\/orphan\/cancel$/,
    query: NO_QUERY,
  },
  {
    method: 'DELETE',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/lineages\/[A-Za-z0-9-]{1,64}$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/report$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/new-work$/,
    query: ['repository'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/remove$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/undo-removal$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/extra$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/activate-repo$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/activate-repo-batch$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/licenses\/repos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/retire$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/action-requests$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/action-requests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/poll$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/configs\/ssh\/cli\/identities\/trusted$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/stores$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/stores\/replication$/,
    query: NO_QUERY,
  },
  {
    method: 'PUT',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/stores\/[a-z0-9][a-z0-9-]{0,31}\/replication$/,
    query: NO_QUERY,
  },
  {
    method: 'DELETE',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/stores\/[a-z0-9][a-z0-9-]{0,31}\/replication$/,
    query: ['lineage'],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/feedback$/,
    query: ['status'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/feedback$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/app-lookup$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/app-lookup\/sample$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/app-summary-yes\/take$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/terms\/status$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/advisories\/feed$/,
    query: ['since'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/console\/forensics\/agent-investigations$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/console\/forensics\/investigations\/[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{1,128}\/timeline$/,
    query: ['from', 'to', 'sort', 'limit', 'cursor'],
  },
  {
    method: 'GET',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/console\/forensics\/investigations\/[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{1,128}\/incidents$/,
    query: NO_QUERY,
  },
];
