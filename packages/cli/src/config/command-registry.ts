/**
 * Command Registry, single source of truth for domain grouping. Help tags and
 * runtime guards are auto-generated from this registry.
 */
export const COMMAND_DOMAINS = {
  INFRASTRUCTURE: 'Infrastructure',
  REPOSITORIES: 'Repositories',
  EXECUTION: 'Execution',
  ORGANIZATION: 'Organization',
  TOOLS: 'Tools',
} as const;

type CommandDomain = keyof typeof COMMAND_DOMAINS;

export interface CommandDef {
  name: string;
  domain: CommandDomain;
  /**
   * Subcommands worth naming explicitly. The value is intentionally empty: the
   * entry exists so a leaf is registered rather than silently absent, which is
   * what `experimental` used to hang off before it was removed.
   */
  subcommands?: Record<string, Record<string, never>>;
}

export const COMMAND_REGISTRY: readonly CommandDef[] = [
  // ── Infrastructure ──────────────────────────────────────────────────
  {
    name: 'machine',
    domain: 'INFRASTRUCTURE',
    subcommands: {
      // containers/services/repos were folded into `machine status --containers` / `--services` / `--repositories` by the P4 reshape; they are not leaves any more, and a registry entry for a command that does not exist is a name waiting to be silently re-bound.
      health: {},
    },
  },
  { name: 'ops', domain: 'INFRASTRUCTURE' },
  { name: 'datastore', domain: 'INFRASTRUCTURE' },
  { name: 'backup', domain: 'INFRASTRUCTURE' },
  { name: 'cluster', domain: 'INFRASTRUCTURE' },
  // Cloud providers machine provisioning draws on (`ai provider` is held for AI providers).
  { name: 'provider', domain: 'INFRASTRUCTURE' },

  // ── Repositories ────────────────────────────────────────────────────
  { name: 'repo', domain: 'REPOSITORIES' },
  // Tested app packages, each installed in a repository of its own.
  { name: 'blueprint', domain: 'REPOSITORIES' },

  // ── Execution ───────────────────────────────────────────────────────
  { name: 'run', domain: 'EXECUTION' },
  // Hidden control surface of the auto-spawned executor daemon (Perf 6);
  // excluded from the generated contract like `run`.
  { name: 'executor-daemon', domain: 'EXECUTION' },
  { name: 'term', domain: 'EXECUTION' },
  // Detached jobs: started by any long command, outlive the connection.
  { name: 'job', domain: 'EXECUTION' },

  // ── Account ────────────────────────────────────────────────────────
  // Sign-in of this device, the plan and its licences, and the account notices (PLAN-cli-vocabulary).
  { name: 'auth', domain: 'TOOLS' },
  { name: 'plan', domain: 'TOOLS' },
  { name: 'notices', domain: 'TOOLS' },
  // The encrypted config store synced through the account server; `config` is the local file.
  { name: 'vault', domain: 'TOOLS' },

  // ── Tools ───────────────────────────────────────────────────────────
  { name: 'config', domain: 'TOOLS' },
  { name: 'doctor', domain: 'TOOLS' },
  { name: 'tools', domain: 'TOOLS' },
  { name: 'update', domain: 'TOOLS' },
  { name: 'preview', domain: 'TOOLS' },
  // The switch for usage data, for the whole device.
  { name: 'telemetry', domain: 'TOOLS' },
  { name: 'vscode', domain: 'TOOLS' },
  { name: 'mcp', domain: 'TOOLS' },
  { name: 'version', domain: 'TOOLS' },
  // Shell completion scripts; the hidden `__complete` lookup is answered outside the tree (cli.ts).
  { name: 'completion', domain: 'TOOLS' },
  { name: 'legal', domain: 'TOOLS' },
  { name: 'feedback', domain: 'TOOLS' },
  // Read verbs of the forensics investigation (PLAN-forensics-investigation D7).
  { name: 'incident', domain: 'TOOLS' },
  { name: 'forensics', domain: 'TOOLS' },
  // Curated security advisories and the deterministic exposure check (PLAN-ai-security-fixes-mobile CL1).
  { name: 'advisory', domain: 'TOOLS' },
  // Stack labels: the evidence-based label proposal (PLAN-ai-security-fixes-mobile SL2).
  { name: 'stack', domain: 'TOOLS' },
  // The enterprise proxy executor daemon.
  { name: 'serve', domain: 'TOOLS' },
  // The self-hosted account server (Elite) as a repo on one machine.
  { name: 'server', domain: 'TOOLS' },
] as const;

/** Lookup a command definition by name. */
export function getCommandDef(commandName: string): CommandDef | undefined {
  return COMMAND_REGISTRY.find((c) => c.name === commandName);
}
