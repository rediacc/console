/**
 * The repo licence payload schema (PLAN-free-tier-org-binding D1, box FB1): v2 and v3 both parse, v3 carries the
 * organization claims, every basis value is accepted and an unknown one refused, an unknown extra field passes and is
 * kept, and a v3 blob missing a claim is refused.
 */
import { describe, expect, it } from 'vitest';
import {
  decodeRepoLicensePayload,
  parseRepoLicense,
  REPO_LICENSE_BASES,
  safeParseRepoLicense,
} from '../repo-license.js';

const v2 = {
  version: 2,
  subscriptionId: 'sub-1',
  machineId: 'm-1',
  clientMachineId: 'c-1',
  repositoryGuid: 'g-1',
  grandGuid: 'g-1',
  kind: 'grand',
  planCode: 'COMMUNITY',
  status: 'ACTIVE',
  maxRepositorySizeGb: 10,
  issuedAt: '2026-12-17T00:00:00.000Z',
  refreshRecommendedAt: '2027-01-16T00:00:00.000Z',
  hardExpiresAt: '2027-05-17T00:00:00.000Z',
  sequence: 4,
  prevChainHash: 'abc',
} as const;

const v3 = { ...v2, version: 3, orgId: 'org-1', basis: 'free', everPaid: false } as const;

function b64(value: unknown): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))));
}

describe('repo licence payload v2 and v3', () => {
  it('parses a v2 payload with no organization claims', () => {
    const parsed = parseRepoLicense(v2);
    expect(parsed.version).toBe(2);
    expect(parsed.orgId).toBeUndefined();
  });

  it('parses a v3 payload with its organization claims', () => {
    const parsed = parseRepoLicense({ ...v3, transferFrom: 'org-0' });
    expect(parsed).toMatchObject({
      version: 3,
      orgId: 'org-1',
      basis: 'free',
      everPaid: false,
      transferFrom: 'org-0',
    });
  });

  it.each(REPO_LICENSE_BASES)('accepts the basis %s', (basis) => {
    expect(parseRepoLicense({ ...v3, basis }).basis).toBe(basis);
  });

  it('refuses an unknown basis', () => {
    expect(safeParseRepoLicense({ ...v3, basis: 'gratis' })).toBeNull();
  });

  it('keeps an unknown extra field on v2 and v3', () => {
    expect(parseRepoLicense({ ...v2, futureClaim: 'x' })).toMatchObject({ futureClaim: 'x' });
    expect(parseRepoLicense({ ...v3, futureClaim: { n: 1 } })).toMatchObject({
      futureClaim: { n: 1 },
    });
  });

  it('refuses a v3 payload missing a claim, and an unknown version', () => {
    const { everPaid, ...noEverPaid } = v3;
    expect(everPaid).toBeDefined();
    expect(safeParseRepoLicense(noEverPaid)).toBeNull();
    const { orgId, ...noOrg } = v3;
    expect(orgId).toBeDefined();
    expect(safeParseRepoLicense(noOrg)).toBeNull();
    expect(safeParseRepoLicense({ ...v3, version: 4 })).toBeNull();
    expect(safeParseRepoLicense({ ...v3, transferFrom: '' })).toBeNull();
  });

  it('decodes a base64 payload, and answers null for garbage', () => {
    expect(decodeRepoLicensePayload(b64(v3))?.orgId).toBe('org-1');
    expect(decodeRepoLicensePayload(b64(v2))?.version).toBe(2);
    expect(decodeRepoLicensePayload('not base64 json')).toBeNull();
  });
});
