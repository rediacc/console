import { describe, expect, it, vi } from 'vitest';
import { ACCOUNT_TOKEN_ENV, acceptCurrentTerms, accountLoginArgs } from '../licence';

describe('accountLoginArgs', () => {
  it('names the token variable and never carries a token value on argv', () => {
    const args = accountLoginArgs('http://127.0.0.1:1');
    expect(args).toEqual([
      'auth',
      'login',
      '--server',
      'http://127.0.0.1:1',
      '--token-env',
      ACCOUNT_TOKEN_ENV,
    ]);
    expect(args).not.toContain('--token');
  });
});

describe('acceptCurrentTerms', () => {
  it('posts the shown-notice digest the server demands', async () => {
    const must = vi.fn((method: string, _path: string) =>
      Promise.resolve(
        method === 'GET'
          ? {
              satisfied: false,
              current: { version: 'v1', sha256: 'abc' },
              consentVariant: 'standard',
            }
          : { accepted: true }
      )
    );
    await acceptCurrentTerms({ must } as never, 'srv');
    const post = must.mock.calls.find((c) => c[0] === 'POST') as unknown[] | undefined;
    expect(post?.[1]).toBe('/portal/terms/accept');
    expect(post?.[2]).toHaveProperty('shownNoticeSha256');
  });
});
