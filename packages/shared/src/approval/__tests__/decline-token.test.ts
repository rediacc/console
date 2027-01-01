/**
 * The push capability token of a decline (PLAN-cli-approval-tap R6, AP16): HMAC(server key, request id), carried in
 * the push URL fragment. One key and id always give one token; another id, another key or a tampered token never
 * match, and the push id round-trips the request id and the token.
 */
import { describe, expect, it } from 'vitest';
import {
  actionDeclineToken,
  declineTokenMatches,
  joinPushApprovalId,
  splitPushApprovalId,
} from '../request.js';

const KEY = 'server-key-0123456789abcdef0123456789';
const ID = '3f1c2b9e-5d0a-4b7e-9c1a-2e6f8d4a7b10';
const OTHER = '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';

describe('decline capability token', () => {
  it('is deterministic, 43 base64url characters, and differs per request id and per key', async () => {
    const token = await actionDeclineToken(KEY, ID);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await actionDeclineToken(KEY, ID)).toBe(token);
    expect(await actionDeclineToken(KEY, OTHER)).not.toBe(token);
    expect(await actionDeclineToken(`${KEY}x`, ID)).not.toBe(token);
  });

  it('matches only the token of the same request id under the same key', async () => {
    const token = await actionDeclineToken(KEY, ID);
    expect(await declineTokenMatches(KEY, ID, token)).toBe(true);
    expect(await declineTokenMatches(KEY, OTHER, token)).toBe(false);
    expect(await declineTokenMatches(`${KEY}x`, ID, token)).toBe(false);
    expect(await declineTokenMatches(KEY, ID, `${token.slice(0, 42)}A`)).toBe(false);
    expect(await declineTokenMatches(KEY, ID, '')).toBe(false);
    expect(await declineTokenMatches(KEY, ID, ID)).toBe(false);
  });

  it('rides the push id as `<requestId>.<token>` and splits back', async () => {
    const token = await actionDeclineToken(KEY, ID);
    const joined = joinPushApprovalId(ID, token);
    expect(joined).toBe(`${ID}.${token}`);
    expect(joined.length).toBeLessThanOrEqual(128);
    expect(splitPushApprovalId(joined)).toEqual({ id: ID, token });
    expect(splitPushApprovalId(ID)).toEqual({ id: ID });
    expect(splitPushApprovalId('appr_1.short')).toEqual({ id: 'appr_1.short' });
  });
});
