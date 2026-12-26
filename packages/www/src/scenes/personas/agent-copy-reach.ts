/**
 * for-ai-agents, row `copyReach`: the agent's copy reaches only the hosts it is allowed; any other connection is
 * refused at once; the original keeps its own network (it is never restricted). Drawn as the original, the agent's
 * copy made from it, and the copy's three ways out: a container registry and a listed host it reaches, and an
 * unlisted host it is refused before.
 * Sources: private/renet/pkg/egress/policy.go:13-18 (anything not allowed is rejected with admin-prohibited, "No
 * route to host" at once), :22-26 (modes registry, hosts, none), :29-33 (a grand is never restricted; a new fork is
 * seeded with registry; the policy is written by root outside the volume, so a container cannot relax it),
 * packages/cli/src/commands/repo-policy.ts (`repo policy set <ref> --egress <policy>`).
 * Re-angle: ai-pentesting's `reach` (pentest-reach) draws the default alone (copy, registry, one refused call); this
 * picture adds where the copy came from and a host the owner listed, the agent's case.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'agent-copy-reach',
  w: 400,
  h: 225,
  nodes: [
    // The original app the agent's copy was made from (its own network is not limited).
    { id: 'original', kind: 'card', x: 16, y: 24, w: 112, h: 48, role: 'live' },
    // The agent's copy.
    { id: 'copy', kind: 'card', x: 16, y: 120, w: 112, h: 64, role: 'copy' },
    // Its three ways out: a container registry, a host the owner listed, any other host.
    { id: 'registry', kind: 'store', x: 256, y: 24, w: 128, h: 48, role: 'neutral' },
    { id: 'listed', kind: 'card', x: 256, y: 92, w: 128, h: 48, role: 'neutral' },
    { id: 'other', kind: 'card', x: 256, y: 160, w: 128, h: 48, role: 'neutral' },
  ],
  edges: [
    { id: 'made', from: 'original', to: 'copy', means: 'creates-copy' },
    { id: 'pull', from: 'copy', to: 'registry', means: 'moves-data', side: 'right' },
    { id: 'listed-host', from: 'copy', to: 'listed', means: 'moves-data', side: 'right' },
    { id: 'call-out', from: 'copy', to: 'other', means: 'denied', side: 'right' },
  ],
  labels: [],
  legend: [
    {
      role: 'copy',
      line: 'dashed',
      mark: 'arrow',
      text: "The agent's copy, made from the original",
    },
    { role: 'flow', mark: 'arrow', text: 'Reaches registries and the hosts you list' },
    { role: 'danger', mark: 'stop', text: 'Any other host: refused at once' },
  ],
  timeline: [],
  description:
    "The original app and the agent's copy made from it; the copy reaches a container registry and one listed host, and its connection to any other host is refused before it arrives.",
};
