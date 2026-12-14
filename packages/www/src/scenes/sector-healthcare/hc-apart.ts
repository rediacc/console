/**
 * healthcare, row `apart`: the clinical systems on one server talk only through what they publish. Each repository
 * has its own Docker daemon (own data root, socket and cgroup) and its own storage. The server refuses a connection
 * from one repository to another's internal (loopback) addresses, and the one path between them is what a repository
 * publishes on the server's address: an HTTPS route or a forwarded TCP/UDP port (an HL7 or DICOM port, say). Drawn as
 * one server holding three systems: the first system's direct connection to the second is refused, while its data
 * reaches the second through the port the second publishes; the third is untouched.
 * Sources (code wins over the docs' "own network"): private/renet/pkg/daemon/systemd.go:541-544, 559-563, 589-627
 * (a dockerd per repository); private/renet/pkg/ebpf/socket_isolation.c:136-177 (connect4 filters only 127.0.0.0/8:
 * another repository's /26 is refused, any other destination, the server's own address included, is allowed);
 * packages/www/src/content/docs/en/rules-of-rediacc-networking.md (routes, `rediacc.tcp_ports` / `udp_ports` labels),
 * limits-networking.md (ports open by default, opening another).
 * Sector review r1: the round-1 picture refused every connection, which a hospital (EHR, lab and PACS exchanging HL7,
 * FHIR and DICOM) reads as wrong; this draws the published path too.
 * Re-angle: dev-defense/ai-pentesting shows a copy with its own Docker and network apart from production; this
 * picture is two peer systems on one hospital server exchanging data through a published door, and nothing else.
 * Sector review r3: the third box had no label; the first legend item now names all three systems, and the flow item
 * names the grey port (the server frame needs none).
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'hc-apart',
  w: 400,
  h: 225,
  nodes: [
    // One server, three clinical systems on it, and the port the second one publishes on the server's address.
    {
      id: 'server',
      kind: 'region',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: ['system-0', 'system-1', 'system-2', 'port'],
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
    { id: 'port', kind: 'card', x: 176, y: 148, w: 48, h: 24, role: 'neutral' },
  ],
  edges: [
    // Straight to the second system's internal address: refused.
    {
      id: 'direct',
      from: 'system-0',
      to: 'system-1',
      means: 'denied',
      points: [
        { x: 112, y: 72 },
        { x: 148, y: 72 },
      ],
    },
    // Through the port the second system publishes: the data arrives.
    {
      id: 'to-port',
      from: 'system-0',
      to: 'port',
      means: 'moves-data',
      points: [
        { x: 72, y: 104 },
        { x: 72, y: 160 },
        { x: 176, y: 160 },
      ],
    },
    {
      id: 'port-in',
      from: 'port',
      to: 'system-1',
      means: 'moves-data',
      points: [
        { x: 200, y: 148 },
        { x: 200, y: 104 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Three clinical systems, each apart, on one server' },
    { role: 'flow', mark: 'arrow', text: 'Via the grey port a system publishes: delivered' },
    { role: 'danger', mark: 'stop', text: "Straight to another system's address: refused" },
  ],
  timeline: [],
  description:
    'One server holding three clinical systems; the first one connecting straight to the second is refused, while its data reaches the second through the port the second publishes on the server; the third stays untouched.',
};
