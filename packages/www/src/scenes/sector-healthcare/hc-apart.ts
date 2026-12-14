/**
 * healthcare, row `apart`: the clinical systems on one server run apart. Each repository has its own Docker daemon
 * (own data root, socket and cgroup) and its own storage, and the server refuses a connection from one repository
 * to another's internal (loopback) addresses. Drawn as one server holding three systems; the first system's
 * connections to the other two are refused before them.
 * Sources (code wins over the docs' "own network"): private/renet/pkg/daemon/systemd.go:541-544, 559-563, 589-627
 * (a dockerd per repository), private/renet/pkg/ebpf/socket_isolation.c:177 ("block cross-repo loopback access").
 * Re-angle: dev-defense/ai-pentesting shows a copy with its own Docker and network apart from production; this
 * picture is three peer systems on one hospital server, none reaching another.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'hc-apart',
  w: 400,
  h: 225,
  nodes: [
    // One server, three clinical systems on it.
    {
      id: 'server',
      kind: 'region',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: ['system-0', 'system-1', 'system-2'],
    },
    // Each system with its own containers inside it.
    ...[32, 160, 288].flatMap((x, i): NodeSpec[] => [
      {
        id: `system-${i}`,
        kind: 'card',
        x,
        y: 40,
        w: 80,
        h: 64,
        role: 'live',
        children: [`containers-${i}`],
      },
      { id: `containers-${i}`, kind: 'row', x: x + 16, y: 60, count: 2, role: 'live' },
    ]),
  ],
  edges: [
    {
      id: 'to-next',
      from: 'system-0',
      to: 'system-1',
      means: 'denied',
      points: [
        { x: 112, y: 72 },
        { x: 148, y: 72 },
      ],
    },
    {
      id: 'to-far',
      from: 'system-0',
      to: 'system-2',
      means: 'denied',
      points: [
        { x: 72, y: 104 },
        { x: 72, y: 168 },
        { x: 328, y: 168 },
        { x: 328, y: 116 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'One hospital server' },
    { role: 'live', text: 'Each system: its own Docker engine and storage' },
    { role: 'danger', mark: 'stop', text: "A connection to another system's address: refused" },
  ],
  timeline: [],
  description:
    'One server holding three clinical systems side by side; the first system tries to connect to the second and to the third, and both connections are refused before they arrive.',
};
