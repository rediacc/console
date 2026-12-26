/**
 * financial-services, row `tokenAddress`: an API token is bound to the address of its first request; the same token
 * used from any other address is refused. Source: packages/www/src/content/docs/en/account-security.md (API tokens:
 * bound to the IP address of its first request; "A token is refused from any address other than its own").
 * Level 2: the token is a key (secret, filled) carried on each request; the use from its own address is a
 * plain link with its pass mark, entering the service from above; the copied token's use is `denied`, stopping
 * short of the service's side, so the two never meet.
 * Sectors review r1 (fix 12): the second machine was filled red although it has not failed; it is grey now and
 * red stays on the refused line alone. The account service is a server (a machine, the large one), not a cloud,
 * named in the legend, since it can run on the institution's own server. The keys are drawn larger for phones.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'bank-token-address',
  w: 400,
  h: 225,
  nodes: [
    // The account service the token signs in to: a server, the larger machine.
    { id: 'service', kind: 'machine', x: 272, y: 72, w: 112, h: 128, role: 'neutral' },
    // The machine the token was made for, and its request carrying the token.
    { id: 'own', kind: 'machine', x: 16, y: 24, w: 96, h: 64, role: 'neutral' },
    { id: 'own-token', kind: 'key', x: 128, y: 40, size: 32, role: 'secret' },
    { id: 'accepted', kind: 'check', x: 216, y: 24, size: 24, role: 'pass' },
    // Another machine sending a copy of the same token: grey, it has not failed; only its request is refused.
    { id: 'other', kind: 'machine', x: 16, y: 136, w: 96, h: 64, role: 'neutral' },
    { id: 'other-token', kind: 'key', x: 128, y: 152, size: 32, role: 'secret' },
  ],
  edges: [
    {
      id: 'use',
      from: 'own',
      to: 'service',
      means: 'links',
      points: [
        { x: 112, y: 56 },
        { x: 328, y: 56 },
        { x: 328, y: 92 },
      ],
    },
    {
      id: 'refused',
      from: 'other',
      to: 'service',
      means: 'denied',
      points: [
        { x: 112, y: 168 },
        { x: 256, y: 168 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'One API token, copied to a second machine' },
    { role: 'neutral', text: 'The account service: the large grey server' },
    { role: 'danger', mark: 'stop', text: 'Refused from any address but its first' },
  ],
  timeline: [],
  description:
    'The same API token on two grey machines: from the machine whose address it first used it is accepted by the account service, a larger grey server; from the other machine the request is refused short of the service.',
};
