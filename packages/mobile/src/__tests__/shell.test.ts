/**
 * The app's own scheme (PLAN-machine-access-approvals MA10): which links name a portal page, for a cloud region and an
 * on-premise server alike, and which name nothing.
 */

import { describe, expect, it } from 'vitest';
import { linkedPage } from '../shell.js';

const link = (page: string) => `rediacc://open?url=${encodeURIComponent(page)}`;

describe('linkedPage', () => {
  it('reads the approve page of any https server', () => {
    const page = 'https://rediacc.example.com:8443/account/approve/r1';
    expect(linkedPage(link(page))).toEqual({
      origin: 'https://rediacc.example.com:8443',
      url: page,
    });
  });

  it('refuses every other link', () => {
    const server = 'https://rediacc.example.com';
    for (const refused of [
      null,
      '',
      'not a link',
      `${server}/account/approve/r1`,
      'rediacc://auth-callback?code=1',
      'rediacc://open',
      link('http://rediacc.example.com/account/approve/r1'),
      link('javascript:alert(1)'),
      link('rediacc.example.com/account/approve/r1'),
      link('https://user:pw@rediacc.example.com/account/approve/r1'),
      link(`${server}/other`),
      link(`${server}/account/../other`),
      link(`${server}/account/%2e%2e/other`),
    ]) {
      expect(linkedPage(refused), String(refused)).toBeNull();
    }
  });
});
