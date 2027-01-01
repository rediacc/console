import { describe, expect, it } from 'vitest';
import vectors from '../__fixtures__/osv-vectors.json' with { type: 'json' };
import {
  compareVersions,
  isVersionAffected,
  type OsvAffected,
  type RangeVerdict,
  schemeForEcosystem,
  type VersionScheme,
} from '../osv-range.js';

const schemes: VersionScheme[] = ['semver', 'dpkg', 'apk'];

function negate(expected: number | null): number | null {
  if (expected === null || expected === 0) return expected;
  return -expected;
}

describe('compareVersions fixture vectors', () => {
  for (const scheme of schemes) {
    const rows = vectors.compare[scheme] as [string, string, number | null][];
    it(`${scheme}: carries vectors`, () => {
      expect(rows.length).toBeGreaterThan(10);
    });
    for (const [a, b, expected] of rows) {
      it(`${scheme}: ${a} vs ${b} -> ${String(expected)}`, () => {
        expect(compareVersions(scheme, a, b)).toBe(expected);
        // The order is antisymmetric: swapping the operands negates the result.
        const swapped = compareVersions(scheme, b, a);
        expect(swapped).toBe(negate(expected));
      });
    }
  }
});

describe('schemeForEcosystem', () => {
  it('maps the implemented ecosystems and refuses the rest', () => {
    expect(schemeForEcosystem('Debian:12')).toBe('dpkg');
    expect(schemeForEcosystem('Ubuntu:22.04:LTS')).toBe('dpkg');
    expect(schemeForEcosystem('Alpine:v3.19')).toBe('apk');
    expect(schemeForEcosystem('npm')).toBe('semver');
    expect(schemeForEcosystem('Go')).toBe('semver');
    expect(schemeForEcosystem('PyPI')).toBeNull();
    expect(schemeForEcosystem('Red Hat')).toBeNull();
  });
});

describe('isVersionAffected OSV fixture vectors', () => {
  for (const group of vectors.affected) {
    for (const [version, expected] of group.cases as [string, RangeVerdict][]) {
      it(`${group.name}: ${version} -> ${expected}`, () => {
        expect(isVersionAffected(version, group.record as OsvAffected)).toBe(expected);
      });
    }
  }

  it('an affected range wins over an unevaluable one', () => {
    const record: OsvAffected = {
      package: { ecosystem: 'npm', name: 'x' },
      ranges: [
        { type: 'GIT', events: [{ introduced: '0' }] },
        { type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '2.0.0' }] },
      ],
    };
    expect(isVersionAffected('1.0.0', record)).toBe('affected');
    expect(isVersionAffected('2.0.0', record)).toBe('unknown');
  });

  it('a malformed event (two keys) is unknown, never not-affected', () => {
    const record = {
      package: { ecosystem: 'npm', name: 'x' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '0', fixed: '1.0.0' }] }],
    } as OsvAffected;
    expect(isVersionAffected('2.0.0', record)).toBe('unknown');
  });

  it('a limit event ends the walk', () => {
    const record: OsvAffected = {
      package: { ecosystem: 'npm', name: 'x' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { limit: '1.5.0' }] }],
    };
    expect(isVersionAffected('1.4.0', record)).toBe('affected');
  });
});
