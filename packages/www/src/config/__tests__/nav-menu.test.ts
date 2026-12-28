import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/translations/en.json';
import {
  getStartedChoices,
  industryLinks,
  type NavLink,
  type NavPanel,
  navMenu,
  SOLUTION_CATEGORY_ORDER,
} from '../nav-menu';
import { liveSectors } from '../sectors';
import { SOLUTION_PAGES } from '../solution-pages';

const PAGES = fileURLToPath(new URL('../../pages/[lang]/', import.meta.url));

function panels(dev = false): NavPanel[] {
  return navMenu('de', dev).flatMap((item) => (item.kind === 'panel' ? [item.panel] : []));
}

function panel(id: NavPanel['id'], dev = false): NavPanel {
  const found = panels(dev).find((p) => p.id === id);
  if (!found) throw new Error(`no ${id} panel`);
  return found;
}

const ids = (links: NavLink[]) => links.map((l) => l.id);
const byText = (a: string, b: string) => a.localeCompare(b);
const lineKeys = (l: NavLink) => [l.labelKey, ...(l.lineKey ? [l.lineKey] : [])];
const groupKeys = (p: NavPanel) => [p.labelKey, ...p.groups.map((g) => g.headingKey)];
const panelIds = (p: NavPanel) => [
  ...p.groups.flatMap((g) => ids(g.items)),
  ...(p.seeAll ? [p.seeAll.id] : []),
  ...ids(p.footer),
];

function allLinks(dev = false): NavLink[] {
  return [
    ...navMenu('de', dev).flatMap((item) =>
      item.kind === 'link'
        ? [item.link]
        : [
            ...item.panel.groups.flatMap((g) => g.items),
            ...(item.panel.seeAll ? [item.panel.seeAll] : []),
            ...item.panel.footer,
          ]
    ),
    ...getStartedChoices('de'),
  ];
}

/** A /de/<path> href resolves to a page file: <path>.astro, <path>/index.astro, or a dynamic sibling. */
function pageExists(href: string): boolean {
  const path = href.split('?')[0].replace(/^\/de\/?/, '');
  if (path === '') return existsSync(`${PAGES}index.astro`);
  if (existsSync(`${PAGES}${path}.astro`) || existsSync(`${PAGES}${path}/index.astro`)) return true;
  const parent = path.split('/').slice(0, -1).join('/');
  return parent !== '' && existsSync(`${PAGES}${parent}/[sector].astro`);
}

function catalogHas(key: string): boolean {
  let node: unknown = en;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}

describe('the header menu', () => {
  it('is Solutions, Built for you and Resources panels, then a plain Pricing link', () => {
    const items = navMenu('de');
    expect(items.map((i) => (i.kind === 'panel' ? i.panel.id : i.link.id))).toEqual([
      'solutions',
      'built-for-you',
      'resources',
      'pricing',
    ]);
    expect(items[3]).toEqual({
      kind: 'link',
      link: { id: 'pricing', href: '/de/pricing', labelKey: 'navigation.pricing' },
    });
  });

  it('lists every solution page exactly once, under its own category, in the category order', () => {
    const solutions = panel('solutions');
    expect(solutions.groups.map((g) => g.id)).toEqual([...SOLUTION_CATEGORY_ORDER]);
    const listed = solutions.groups.flatMap((g) => ids(g.items));
    expect([...listed].sort(byText)).toEqual(Object.keys(SOLUTION_PAGES).sort(byText));
    expect(listed).toHaveLength(21);
    for (const group of solutions.groups) {
      for (const item of group.items) {
        const config = SOLUTION_PAGES[item.id];
        expect(config.category).toBe(group.id);
        expect(item.href).toBe(`/de/solutions/${item.id}`);
        // The page's own catalog label and blurb, not new copy.
        expect(item.labelKey).toBe(`pages.solutionPages.${config.contentKey}.label`);
        expect(item.lineKey).toBe(`pages.solutionPages.${config.contentKey}.blurb`);
      }
    }
    expect(solutions.seeAll?.href).toBe('/de/solutions');
  });

  it('names roles with icons and taglines, then the industries the build shows', () => {
    const built = panel('built-for-you', true);
    const [roles, industries] = built.groups;
    expect(roles.items.map((i) => i.id)).toEqual([
      'for-devops',
      'for-ctos',
      'for-ceos',
      'for-ai-agents',
    ]);
    expect(roles.items.every((i) => i.icon && i.lineKey)).toBe(true);
    expect(industries.items).toEqual(industryLinks('de', true));
    expect(built.footer.map((l) => l.href)).toEqual([
      '/de/partners',
      '/de/partners/find',
      '/de/professional-services',
      '/de/contact',
    ]);
  });

  it('gives Resources the docs categories (deep-linked into the browse filter), reading and the tool', () => {
    const resources = panel('resources');
    expect(resources.groups.map((g) => g.id)).toEqual(['docs', 'read', 'tool']);
    expect(resources.groups[0].items.map((i) => i.href)).toEqual([
      '/de/docs?category=Tutorials',
      '/de/docs?category=Guides',
      '/de/docs?category=Concepts',
      '/de/docs?category=Reference',
      '/de/docs?category=Use%20Cases',
    ]);
    expect(resources.seeAll?.href).toBe('/de/docs');
  });

  it('gives every row of every panel a one-line description except the industry names', () => {
    for (const p of panels(true)) {
      for (const group of p.groups) {
        if (group.id === 'industries') continue;
        expect(
          group.items.every((i) => i.lineKey),
          `${p.id}/${group.id}`
        ).toBe(true);
      }
    }
  });

  it('links only to pages that exist', () => {
    const missing = allLinks(true)
      .filter((l) => l.href.startsWith('/de'))
      .filter((l) => !pageExists(l.href))
      .map((l) => l.href);
    expect(missing).toEqual([]);
  });

  it('has an English catalog entry for every label and line it names', () => {
    const keys = [...allLinks(true).flatMap(lineKeys), ...panels(true).flatMap(groupKeys)];
    expect(keys.filter((k) => !catalogHas(k))).toEqual([]);
  });

  it('uses unique ids within a panel, so analytics and tests can tell rows apart', () => {
    for (const p of panels(true)) {
      const all = panelIds(p);
      expect(new Set(all).size, p.id).toBe(all.length);
    }
  });
});

describe('the careers entry', () => {
  const careersHrefs = (careers?: boolean) =>
    navMenu('de', true, careers)
      .flatMap((item) =>
        item.kind === 'panel'
          ? [...item.panel.groups.flatMap((g) => g.items), ...item.panel.footer]
          : [item.link]
      )
      .map((l) => l.href)
      .filter((href) => href.includes('/work-with-us'));

  it('is absent from the menu while the build switch is off, and in it by default', () => {
    expect(careersHrefs()).toEqual(['/de/work-with-us']);
    expect(careersHrefs(false)).toEqual([]);
  });

  it('sits after Company in the Resources footer while on', () => {
    const resources = navMenu('de', false, true).find(
      (item) => item.kind === 'panel' && item.panel.id === 'resources'
    );
    if (resources?.kind !== 'panel') throw new Error('no resources panel');
    expect(resources.panel.footer.slice(0, 2)).toEqual([
      { id: 'company', href: '/de/company', labelKey: 'footer.organizationLinks.aboutUs' },
      { id: 'work-with-us', href: '/de/work-with-us', labelKey: 'navigation.workWithUs' },
    ]);
    expect(careersHrefs(true)).toEqual(['/de/work-with-us']);
  });
});

describe('the Industries links', () => {
  it('lists the overview first, then every sector a build may show, in its language', () => {
    const links = industryLinks('ar', true);
    expect(links[0]).toEqual({
      id: 'industries',
      href: '/ar/industries',
      labelKey: 'navigation.industries.overview',
    });
    expect(links.slice(1).map((l) => l.href)).toEqual(
      liveSectors(true).map((s) => `/ar/industries/${s.slug}`)
    );
  });

  it('names only the published sectors in a production build', () => {
    const published = liveSectors(false).length;
    expect(industryLinks('en', false)).toHaveLength(published === 0 ? 0 : 1 + published);
  });
});

describe('the Get started chooser', () => {
  it('offers the free account (the portal) and the CLI (the install page), in that order', () => {
    expect(getStartedChoices('fr').map((c) => [c.id, c.href])).toEqual([
      ['account', '/account/'],
      ['install', '/fr/install'],
    ]);
  });
});
