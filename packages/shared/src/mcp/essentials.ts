/**
 * The tools most questions need, for a connection of an AI app that loads every tool at once. A person picks them when
 * making the connection (portal, "Agents"), and they become its ordinary tool list, so each keeps its schema and its
 * read-only mark, and the grant only gets narrower. Apps that look tools up when needed (Claude Code, Cursor and
 * claude.ai by default) do better with all of them. `help` stays in every connection and names what is left out.
 */
export const ESSENTIAL_TOOLS = [
  'machine_list',
  'machine_health',
  'machine_status',
  'repo_list',
  'repo_status',
  'repo_logs',
  'repo_cat',
  'repo_diff',
  'repo_fork',
  'repo_create',
  'repo_up',
  'repo_down',
  'repo_exec',
  'repo_delete',
  'backup_manifests',
  'backup_status',
  'backup_run',
  'backup_restore',
  'job_status',
  'job_wait',
] as const;
