/**
 * public-sector, row `departmentKeys`: applications of different departments share one server, yet each one's
 * storage is encrypted with its own key, and a direct connection from one application to another's local
 * addresses is refused by default. Sources: src/content/docs/en/repositories.md (a repository is a LUKS-encrypted
 * disk image with its own Docker daemon and its own range of loopback addresses); rules-of-rediacc-networking.md
 * ("Repositories cannot reach each other. The kernel blocks connections to addresses outside the repository's own
 * range"); private/renet/pkg/ebpf/socket_isolation.c handle_connect4 (only loopback destinations are filtered, so
 * published routes and forwarded ports still flow). Round 1 review: each application now holds its own key and its
 * own locked storage inside its own box, so the three keys read as three, not one shared key.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const APPS = [40, 152, 264] as const;

export const scene: Scene = {
  id: 'public-department-keys',
  w: 400,
  h: 225,
  nodes: [
    // One shared server (a plain container: the machine glyph's own slots would cross the applications).
    {
      id: 'server',
      kind: 'card',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: APPS.flatMap((_, i) => [`app-${i}`, `key-${i}`, `store-${i}`]),
    },
    // Three departments' applications, each with its own key above its own locked storage.
    ...APPS.flatMap((x, i): NodeSpec[] => [
      {
        id: `app-${i}`,
        kind: 'card',
        x,
        y: 64,
        w: 96,
        h: 128,
        role: 'live',
        children: [`key-${i}`, `store-${i}`],
      },
      { id: `key-${i}`, kind: 'key', x: x + 36, y: 76, size: 24, role: 'secret' },
      {
        id: `store-${i}`,
        kind: 'store',
        x: x + 8,
        y: 120,
        w: 80,
        h: 56,
        role: 'neutral',
        lock: 'closed',
      },
    ]),
  ],
  edges: [
    // A direct connection from one application to another's is refused.
    {
      id: 'reach',
      from: 'app-0',
      to: 'app-1',
      means: 'denied',
      points: [
        { x: 88, y: 64 },
        { x: 88, y: 36 },
        { x: 200, y: 36 },
        { x: 200, y: 52 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: "Each application's own key" },
    { role: 'danger', mark: 'stop', text: 'A direct connection is refused by default' },
    { role: 'neutral', text: 'One shared server' },
  ],
  timeline: [],
  description:
    'One server holds three applications side by side, each with its own key and its own locked storage below it; a direct line from the first towards the second stops short, refused.',
};
