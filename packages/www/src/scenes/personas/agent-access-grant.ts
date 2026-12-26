/**
 * for-ai-agents, row `scopedAccess`: a remote agent's access (an agent grant). Drawn as two agents' machines, the
 * access both use (its tool list, the tools it admits ticked, and its lifetime: 7 days by default on a 30-day axis),
 * and the one config it reaches; one agent's access is revoked, so its next call is refused.
 * Sources: private/account/src/types/agent-grant.ts (exactly one `configId`, D55; scope readOnly and a tool list),
 * packages/shared/src/mcp-host/scope.ts `scopeAdmitsTool` (read-only and the tool list shape the listing and refuse a
 * call outside it), private/account/src/services/agent-grant.service.ts (AGENT_GRANT_DEFAULT_TTL_MS 7 days,
 * AGENT_GRANT_MAX_TTL_MS 30 days; `revoke` and `revokeAll`), private/account/src/routes/agent-grants.ts (DELETE /:id
 * revokes one, POST /revoke-all is the owner's or admin's kill switch), packages/shared/src/mcp-host/rate.ts
 * (RATE_CALLS_PER_MINUTE 60, in the row's words and the alt, not drawn).
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

/** The access's tool list: each tool's y, the length of its name, and whether the access admits it. */
const TOOLS = [
  { y: 32, name: 72, admitted: true },
  { y: 60, name: 48, admitted: false },
  { y: 88, name: 64, admitted: true },
];

/** The lifetime axis: 30 days over 120 units, so 7 days is 28. */
const AXIS_X = 160;
const AXIS_W = 120;
const SEVEN_DAYS = 28;

export const scene: Scene = {
  id: 'agent-access-grant',
  w: 400,
  h: 225,
  nodes: [
    // Two agents' machines: the first uses its access, the second's access was revoked.
    { id: 'agent', kind: 'machine', x: 16, y: 24, w: 96, h: 64, role: 'neutral' },
    { id: 'revoked-agent', kind: 'machine', x: 16, y: 112, w: 96, h: 64, role: 'neutral' },
    // The access: its tool list and its lifetime.
    {
      id: 'access',
      kind: 'card',
      x: 144,
      y: 16,
      w: 152,
      h: 184,
      role: 'neutral',
      children: [
        ...TOOLS.map((_, i) => `tool-${i}`),
        ...TOOLS.flatMap((t, i) => (t.admitted ? [`tool-${i}-admitted`] : [])),
        'lifetime',
        'expiry',
      ],
    },
    ...TOOLS.flatMap(({ y, name, admitted }, i): NodeSpec[] => [
      {
        id: `tool-${i}`,
        kind: 'line',
        x: 160,
        y: y + 8,
        to: [{ x: 160 + name, y: y + 8 }],
        role: 'neutral',
      },
      ...(admitted
        ? [
            {
              id: `tool-${i}-admitted`,
              kind: 'check' as const,
              x: 264,
              y,
              size: 20,
              role: 'pass' as const,
            },
          ]
        : []),
    ]),
    // How long it lasts: 7 days by default, on an axis that ends at the 30-day maximum.
    { id: 'lifetime', kind: 'bar', x: AXIS_X, y: 128, w: SEVEN_DAYS, h: 20, role: 'neutral' },
    {
      id: 'expiry',
      kind: 'axis',
      x: AXIS_X,
      y: 156,
      w: AXIS_W,
      ticks: [AXIS_X, AXIS_X + SEVEN_DAYS, AXIS_X + AXIS_W],
      tick: 20,
      role: 'neutral',
    },
    // The one config the access reaches.
    { id: 'config', kind: 'store', x: 328, y: 80, w: 56, h: 56, role: 'neutral' },
  ],
  edges: [
    // Straight across, each at its machine's middle; explicit, so the picture does not depend on the kit's routing.
    {
      id: 'uses',
      from: 'agent',
      to: 'access',
      means: 'links',
      points: [
        { x: 112, y: 56 },
        { x: 144, y: 56 },
      ],
    },
    // A denied flow stops DENY_GAP (12) short of its target.
    {
      id: 'refused',
      from: 'revoked-agent',
      to: 'access',
      means: 'denied',
      points: [
        { x: 112, y: 144 },
        { x: 132, y: 144 },
      ],
    },
    {
      id: 'reaches',
      from: 'access',
      to: 'config',
      means: 'links',
      points: [
        { x: 296, y: 108 },
        { x: 328, y: 108 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'pass', mark: 'tick', text: 'The tools you list, read-only if you choose' },
    { role: 'neutral', text: 'Expiry: 7 days by default, at most 30' },
    { role: 'danger', mark: 'stop', text: 'Revoke one agent or all: next call refused' },
  ],
  timeline: [],
  description:
    "Two agents' machines and the access they use: its tool list with the allowed tools ticked, a lifetime of 7 days by default on a 30-day axis, and one config it reaches; the second agent's access is revoked and its call is refused.",
  figures: [
    { text: '7 days', drawn: 'lifetime' },
    { text: '30 days', drawn: 'expiry' },
  ],
};
