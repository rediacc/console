/**
 * public-sector, mechanism: the account server, the web portal and the application machines all run inside the
 * institution's own network; the account server issues each machine's license there. Sources:
 * src/content/docs/en/on-premise.md (account server, web portal and CLI distribution on infrastructure the
 * customer controls; the server manages its own licenses within the plan's limits),
 * src/content/docs/en/on-premise-licensing.md (licenses issued locally).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'public-own-premises',
  w: 400,
  h: 225,
  nodes: [
    // The institution's own network: everything the product needs sits inside it.
    {
      id: 'institution',
      kind: 'region',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: ['account-server', 'portal', 'app-a', 'app-b', 'app-c'],
    },
    // The account server and the web portal it serves.
    { id: 'account-server', kind: 'machine', x: 104, y: 32, w: 96, h: 64, role: 'live' },
    { id: 'portal', kind: 'window', x: 232, y: 32, w: 96, h: 64, role: 'live' },
    // The machines the applications run on, each licensed by the account server.
    { id: 'app-a', kind: 'machine', x: 32, y: 128, w: 96, h: 64, role: 'live' },
    { id: 'app-b', kind: 'machine', x: 152, y: 128, w: 96, h: 64, role: 'live' },
    { id: 'app-c', kind: 'machine', x: 272, y: 128, w: 96, h: 64, role: 'live' },
  ],
  edges: [
    { id: 'serves-portal', from: 'account-server', to: 'portal', means: 'links', head: false },
    { id: 'licenses-a', from: 'account-server', to: 'app-a', means: 'links', side: 'bottom' },
    { id: 'licenses-b', from: 'account-server', to: 'app-b', means: 'links', side: 'bottom' },
    { id: 'licenses-c', from: 'account-server', to: 'app-c', means: 'links', side: 'bottom' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: "The institution's own network" },
    { role: 'live', text: 'Account server, portal and application machines' },
  ],
  timeline: [],
  description:
    "Inside one outline, the institution's network, the account server stands beside its web portal and is linked to three application machines below it; nothing outside the outline is needed.",
};
