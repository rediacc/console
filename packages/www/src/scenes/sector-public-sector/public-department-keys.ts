/**
 * public-sector, row `departmentKeys`: applications of different departments share one server, yet each is
 * encrypted with its own key and kept apart: one cannot read another's storage. Sources:
 * src/content/docs/en/rules-of-rediacc-security.md ("each repository has its own key"; "Each repository's Docker
 * daemon, network and storage are separate from every other repository on the machine"; sandbox: "other
 * repositories are unreadable").
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const APPS = [40, 152, 264];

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
      children: APPS.flatMap((_, i) => [`app-${i}`, `key-${i}`]),
    },
    // Three departments' applications, each locked by its own key.
    ...APPS.flatMap((x, i): NodeSpec[] => [
      {
        id: `app-${i}`,
        kind: 'card',
        x,
        y: 112,
        w: 96,
        h: 64,
        role: 'live',
        children: [`key-${i}`],
      },
      { id: `key-${i}`, kind: 'key', x: x + 36, y: 132, size: 24, role: 'secret' },
    ]),
  ],
  edges: [
    // One application reaching for another's data is refused.
    {
      id: 'reach',
      from: 'app-0',
      to: 'app-1',
      means: 'denied',
      points: [
        { x: 88, y: 112 },
        { x: 88, y: 64 },
        { x: 200, y: 64 },
        { x: 200, y: 100 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: "Each department's application has its own key" },
    { role: 'danger', mark: 'stop', text: "One application cannot open another's" },
    { role: 'neutral', text: 'One shared server' },
  ],
  timeline: [],
  description:
    'One server holds three applications side by side, each with a key of its own; a line from the first towards the second stops short, refused.',
};
