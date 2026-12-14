/**
 * failover-testing, row `cleanup`: the drill copy lives on the standby machine, apart from production, and is deleted
 * when the check is finished.
 * Rows review r3: "separate is not shown because production is absent"; and the freed-disk bars repeated
 * infrastructure-costs r2 and safe-os r3. Now production on its machine, the standby apart from it, and the drill
 * copy on the standby, struck: deleted when done.
 * Level 2 (r5): the deleted drill copy is `removed` (the kit's one strike, grey), not a struck purple card.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'standby-disk-freed',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'production-machine',
      kind: 'region',
      x: 16,
      y: 40,
      w: 152,
      h: 144,
      role: 'neutral',
      children: ['production'],
    },
    { id: 'production', kind: 'card', x: 32, y: 88, w: 120, h: 48, role: 'live' },
    {
      id: 'standby',
      kind: 'region',
      x: 232,
      y: 40,
      w: 152,
      h: 144,
      role: 'neutral',
      children: ['drill'],
    },
    { id: 'drill', kind: 'card', x: 248, y: 88, w: 120, h: 48, role: 'neutral', state: 'removed' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'live', text: 'Production, on its own machine' },
    { role: 'neutral', text: 'The standby machine, apart from production' },
    { role: 'neutral', line: 'struck', text: 'The drill copy, deleted when done' },
  ],
  timeline: [],
  description:
    'Production on its own machine; apart from it, the standby machine holds the drill copy, struck through: deleted when the check is done.',
};
