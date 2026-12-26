/**
 * failover-testing, row `checks`: the drill copy has to pass each service's health check; a failing one is a gap to
 * fix before a real outage finds it.
 * Rows review r3: production is the `cleanup` row's (it shows the separation); this picture is the verdicts alone,
 * one per service, inside the drill copy.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const FAILS = 2;
const services: NodeSpec[] = Array.from({ length: 4 }, (_, i): NodeSpec[] => [
  {
    id: `service-${i}`,
    kind: 'card',
    x: 88,
    y: 36 + i * 40,
    w: 224,
    h: 32,
    role: 'copy',
    children: [`verdict-${i}`],
  },
  i === FAILS
    ? { id: `verdict-${i}`, kind: 'cross', x: 280, y: 40 + i * 40, size: 24, role: 'danger' }
    : { id: `verdict-${i}`, kind: 'check', x: 280, y: 40 + i * 40, size: 24, role: 'pass' },
]).flat();

export const scene: Scene = {
  id: 'per-service-verdicts',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'drill',
      kind: 'card',
      x: 72,
      y: 20,
      w: 256,
      h: 184,
      role: 'copy',
      children: services.map((n) => n.id),
    },
    ...services,
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'copy', text: 'Each service of the drill copy' },
    { role: 'pass', mark: 'tick', text: 'Passed its health check' },
    { role: 'danger', mark: 'cross', text: 'Failed: a gap to fix first' },
  ],
  timeline: [],
  description:
    'The drill copy with four services, each with its own verdict: three pass their health check and one fails, a gap to fix.',
};
