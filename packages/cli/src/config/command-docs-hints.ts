/**
 * Palette search keywords and list-output tabulation hints, split out of
 * command-docs.ts to stay under the max-lines budget. Dependency-free, like
 * command-docs.ts, and re-exported from it so importers keep one path.
 */

/** Tabulation hint for a list command's `-o json` output. */
export interface CommandOutputHintDef {
  /** The column that identifies a row (a name or id). Must be in `columns`. */
  primaryKey: string;
  /** Column keys in display order, read from the real output implementation. */
  columns: readonly string[];
}

export const COMMAND_KEYWORDS: Record<string, readonly string[]> = {
  // ── repo lifecycle ───────────────────────────────────────────────────────
  'repo up': ['deploy', 'start', 'boot', 'launch', 'compose'],
  'repo down': ['stop', 'halt', 'teardown', 'shutdown'],
  'repo create': ['new', 'init', 'provision'],
  'repo fork': ['clone', 'cow', 'branch', 'copy', 'snapshot'],
  'repo delete': ['remove', 'rm', 'destroy', 'teardown'],
  'repo list': ['ls', 'repos', 'inventory'],
  'repo push': ['upload', 'backup', 'replicate', 'send'],
  'repo pull': ['download', 'fetch', 'restore', 'retrieve'],
  'repo migrate': ['move', 'relocate', 'transfer', 'cutover'],
  'repo diff': ['compare', 'delta', 'changes'],
  'repo promote': ['publish', 'finalize', 'graduate', 'merge'],
  'repo freeze': ['maintenance', 'pause', 'downtime', 'writes'],
  'repo thaw': ['unfreeze', 'resume', 'maintenance', 'writes'],
  'repo route switch': ['blue-green', 'cutover', 'traffic', 'fork'],
  'repo route reset': ['blue-green', 'rollback', 'traffic', 'revert'],
  'repo logs': ['log', 'tail', 'output', 'container'],
  'repo exec': ['run', 'shell', 'command', 'container'],
  'repo cat': ['read', 'view', 'print', 'file', 'show'],
  'repo sync upload': ['push', 'copy', 'rsync', 'files'],
  'repo sync download': ['pull', 'fetch', 'rsync', 'files'],
  'repo secret set': ['env', 'credential', 'password', 'store'],
  'repo import-check': ['import', 'onboard', 'existing', 'migrate', 'move', 'inspect', 'scan'],
  'repo secret get': ['env', 'credential', 'read', 'reveal'],
  // ── apps ─────────────────────────────────────────────────────────────────
  'backup store key set': ['s3', 'r2', 'bucket', 'credential', 'cleanup', 'delete-key'],
  'backup store key remove': ['s3', 'r2', 'bucket', 'credential', 'forget', 'delete-key'],
  'blueprint list': ['apps', 'catalog', 'templates', 'store'],
  'blueprint show': ['app', 'questions', 'requirements', 'info'],
  'blueprint install': ['app', 'wordpress', 'deploy', 'setup'],
  'blueprint publish': ['app', 'public', 'expose', 'certificate', 'domain'],
  // ── machine ──────────────────────────────────────────────────────────────
  'machine add': ['register', 'host', 'server', 'node'],
  'machine remove': ['delete', 'rm', 'deregister', 'unregister'],
  'machine list': ['ls', 'hosts', 'servers', 'inventory', 'nodes'],
  'machine status': ['info', 'health', 'inspect', 'overview'],
  'machine provision': ['create', 'vm', 'cloud', 'spinup', 'tofu'],
  // ── backup ───────────────────────────────────────────────────────────────
  'backup run': ['execute', 'snapshot', 'save', 'trigger'],
  'backup list': ['ls', 'snapshots', 'archives', 'restores'],
  'backup restore': ['recover', 'download', 'rollback'],
  'backup strategy set': ['schedule', 'policy', 'configure', 'cron'],
  // ── datastore ────────────────────────────────────────────────────────────
  'datastore create': ['new', 'pool', 'volume', 'storage'],
  'datastore attach': ['mount', 'connect', 'bind'],
  'datastore fork': ['clone', 'cow', 'snapshot', 'copy'],
  'datastore list': ['ls', 'pools', 'volumes', 'datastores'],
  // ── cluster ──────────────────────────────────────────────────────────────
  'cluster create': ['new', 'k8s', 'kubernetes', 'provision'],
  'cluster fork': ['clone', 'cow', 'copy', 'k8s'],
  'cluster join': ['add', 'enroll', 'node', 'member', 'k8s'],
  // ── access ───────────────────────────────────────────────────────────────
  'term connect': ['ssh', 'shell', 'terminal', 'console', 'login'],
  'vscode connect': ['code', 'editor', 'ide', 'remote', 'tunnel'],
  // ── jobs ─────────────────────────────────────────────────────────────────
  'job list': ['ls', 'jobs', 'tasks', 'queue'],
  'job status': ['info', 'state', 'progress', 'inspect'],
  'job logs': ['log', 'tail', 'output'],
  'job wait': ['follow', 'resume', 'block', 'attach'],
  'job cancel': ['kill', 'stop', 'abort', 'terminate'],
  // ── config / server / diagnostics ────────────────────────────────────────
  'config init': ['setup', 'create', 'configure', 'profile'],
  serve: ['daemon', 'executor', 'host', 'api'],
  'server install': ['elite', 'self-hosted', 'on-premise', 'onprem'],
  doctor: ['diagnose', 'check', 'troubleshoot', 'health'],
  update: ['upgrade', 'version', 'self-update'],
};

export const COMMAND_OUTPUT_HINTS: Record<string, CommandOutputHintDef> = {
  'job list': {
    primaryKey: 'id',
    columns: ['id', 'state', 'function', 'repo', 'started', 'duration'],
  },
  'machine list': {
    primaryKey: 'name',
    columns: ['name', 'ip', 'user', 'port', 'datastore'],
  },
  'provider list': {
    primaryKey: 'name',
    columns: ['name', 'provider', 'region', 'instanceType', 'sshUser'],
  },
  'blueprint list': {
    primaryKey: 'name',
    columns: ['name', 'does', 'needs'],
  },
  'repo list': {
    primaryKey: 'name',
    columns: [
      'name',
      'tag',
      'type',
      'size',
      'mounted',
      'docker',
      'containers',
      'services',
      'modified',
    ],
  },
  'repo secret list': {
    primaryKey: 'key',
    columns: ['key', 'mode'],
  },
  'repo admin archive list': {
    primaryKey: 'name',
    columns: ['name', 'tag', 'guid', 'credential', 'deletedAt'],
  },
  'repo deleted list': {
    primaryKey: 'guid',
    columns: ['machine', 'name', 'guid', 'size', 'ends', 'problem'],
  },
  'repo admin orphan list': {
    primaryKey: 'guid',
    columns: [
      'guid',
      'verdict',
      'reason',
      'mounted',
      'running',
      'containers',
      'isFork',
      'size',
      'modified',
    ],
  },
  'repo admin autostart list': {
    primaryKey: 'repository',
    columns: ['repository', 'guid', 'enabled', 'onDisk'],
  },
  'repo exact-browse status': {
    primaryKey: 'repository',
    columns: ['repository', 'guid', 'enabled', 'keyActive', 'cryptsetupOk', 'listingSource'],
  },
  'backup list': {
    primaryKey: 'name',
    columns: ['mode', 'name', 'guid', 'size', 'modified'],
  },
  'datastore list': {
    primaryKey: 'name',
    columns: ['name', 'backend', 'size', 'cluster', 'attachedTo', 'writes', 'repos'],
  },
  'config list': {
    primaryKey: 'name',
    columns: ['name', 'active', 'machines', 'status'],
  },
  'config field list': {
    primaryKey: 'pointer',
    columns: ['pointer', 'kind', 'redactAs', 'commit', 'encryptAtRest'],
  },
  // SKIPPED (non-tabular / unstable output, deliberately no hint): backup strategy list, free-text `info` lines, not a table repo admin template list, padded `info` lines, not a table vscode list, custom connection renderer, not `-o json` datastore snapshot list, prints raw renet JSON verbatim cluster snapshot list, prints the raw snapshot array verbatim
};
