/**
 * financial-services, row `tokenAddress`: an API token is bound to the address of its first request; the same token
 * used from any other address is refused. Source: packages/www/src/content/docs/en/account-security.md (API tokens:
 * bound to the IP address of its first request; "A token is refused from any address other than its own").
 * Level 2: the token is a key (secret, filled) carried on each request; the use from its own address is a
 * plain link with its pass mark, entering the service from above; the copied token's use is `denied`, stopping
 * short of the service's side, so the two never meet.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'bank-token-address',
  w: 400,
  h: 225,
  nodes: [
    // The account service the token signs in to.
    { id: 'service', kind: 'cloud', x: 272, y: 88, w: 112, h: 96, role: 'neutral' },
    // The machine the token was made for, and its request carrying the token.
    { id: 'own', kind: 'machine', x: 16, y: 24, w: 96, h: 64, role: 'neutral' },
    { id: 'own-token', kind: 'key', x: 132, y: 44, size: 24, role: 'secret' },
    { id: 'accepted', kind: 'check', x: 216, y: 24, size: 24, role: 'pass' },
    // Another machine sending a copy of the same token.
    { id: 'other', kind: 'machine', x: 16, y: 136, w: 96, h: 64, role: 'danger' },
    { id: 'other-token', kind: 'key', x: 132, y: 156, size: 24, role: 'secret' },
  ],
  edges: [
    {
      id: 'use',
      from: 'own',
      to: 'service',
      means: 'links',
      points: [
        { x: 112, y: 56 },
        { x: 324, y: 56 },
        { x: 324, y: 108 },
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
    { role: 'pass', mark: 'tick', text: 'Accepted from the address it first used' },
    { role: 'danger', mark: 'stop', text: 'Refused from any other address' },
  ],
  timeline: [],
  description:
    'The same API token on two machines: from the machine whose address it first used it is accepted by the account service, from the other machine it is refused short of the service.',
};
