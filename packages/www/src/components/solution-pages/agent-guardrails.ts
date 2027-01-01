/**
 * The /for-ai-agents page's own sections ("AI agents, with guardrails", operator-approved design 2026-12-17), drawn
 * by AgentGuardrails.astro between the film and the related solutions. The words are the page's catalog subtree
 * (pages.personaPages.forAiAgents); the pictures stay in rows.ts (ROW_PICTURES) and mechanism.ts. Kept here, in
 * code and not in the catalog: the limits' order, each limit's proof page (so a translation can never point at
 * another page), and the terminal lines of the film's illustration (commands and a CLI message, not translated).
 */

/** The six limits, in the page's order: each a `rows.<key>` in the catalog and the docs page that proves it. */
export const AGENT_LIMITS = [
  // The grand-repository guard: rdc refuses a change to an original in agent mode (packages/cli/src/utils/agent-guard.ts).
  { key: 'copyFirst', proof: '/docs/ai-agents-safety' },
  // One approval per command, once (portal chat); --confirm-grand or an MCP prompt for a local agent.
  { key: 'approval', proof: '/docs/security-model-approvals' },
  // The fork egress policy (registry by default) and per-repository network isolation (docs/networking).
  { key: 'copyReach', proof: '/docs/repositories-limits#fork-egress' },
  // Remote grants: one config, read-only, tool allowlist, expiry (AGENT_GRANT_DEFAULT_TTL_MS = 7 days and
  // AGENT_GRANT_MAX_TTL_MS = 30 days in private/account/src/services/agent-grant.service.ts), 60 calls a minute
  // (packages/shared/src/mcp-host/rate.ts), revoke and revoke-all. Drawn (agent-access-grant), so it sits fourth:
  // the drawn limits come first and the numbers stay in reading order.
  { key: 'scopedAccess', proof: '/docs/ai-agents-mcp-remote' },
  // Redaction stubs, --reveal refused to agents, the --current precondition.
  { key: 'secretsMasked', proof: '/docs/ai-agents-safety-secrets' },
  // rdc repo commit / diff / checkout, verified end to end by the branching tutorial recording.
  { key: 'checkpoint', proof: '/docs/checkpoints-and-history' },
] as const;

/** The limits drawn as illustrated rows (their picture in ROW_PICTURES); the rest are cards. */
export const ILLUSTRATED_LIMITS: readonly string[] = [
  'copyFirst',
  'approval',
  'copyReach',
  'scopedAccess',
] as const;

/** The "How it connects" row with its picture (agentMcpTools). */
export const CONNECT_ROW = 'listsTools';

/** The built-in assistant's page, linked from this page (and back from /ai). */
export const AI_PAGE_HREF = '/ai';

export type TerminalLine = { kind: 'command' | 'refused' | 'hint' | 'ok'; text: string };

/**
 * The four lines the film shows, as a captioned illustration. Invented names (orders, fra-1). The refusal is the
 * CLI's own message (packages/cli/src/i18n/locales/en/cli.json `grandGuard`, first two sentences), the hint its
 * first workflow step with the tag filled in.
 */
export const AGENT_TERMINAL_LINES: readonly TerminalLine[] = [
  { kind: 'command', text: 'rdc repo up orders@fra-1' },
  {
    kind: 'refused',
    text: '"orders" is a grand (production) repository. Agents cannot modify grand repositories directly.',
  },
  { kind: 'hint', text: 'Use a fork instead: rdc repo fork orders --tag fix' },
  { kind: 'ok', text: 'rdc repo fork orders --tag fix' },
];

/** The prompt in front of an agent's command. */
export const AGENT_PROMPT = 'agent>';
