import { describe, expect, it } from 'vitest';
import { liveSectors } from '../../config/sectors';
import { industryLinks } from '../IndustriesColumn';
import { sectorProofHref } from '../solution-pages/sector-proof';

const t = (key: string) => key;

describe('the Industries links (the menu column and the drawer group)', () => {
  it('lists the overview first, then every sector a build may show, in its language', () => {
    const links = industryLinks('ar', t, true);
    expect(links[0]).toEqual({
      href: '/ar/industries',
      label: 'navigation.industries.overview',
      overview: true,
      dest: 'industries',
    });
    expect(links.slice(1).map((l) => l.href)).toEqual(
      liveSectors(true).map((s) => `/ar/industries/${s.slug}`)
    );
    expect(links.slice(1).every((l) => !l.overview)).toBe(true);
  });

  it('names only the published sectors in a production build', () => {
    expect(industryLinks('en', t, false)).toHaveLength(1 + liveSectors(false).length);
  });
});

describe('a sector proof link', () => {
  it('takes the visitor language and leaves an external URL alone', () => {
    expect(sectorProofHref('de', '/{lang}/data-processing-agreement')).toBe(
      '/de/data-processing-agreement'
    );
    expect(sectorProofHref('de', '/service-level-agreement')).toBe('/de/service-level-agreement');
    expect(sectorProofHref('de', 'https://example.com/x')).toBe('https://example.com/x');
  });
});
