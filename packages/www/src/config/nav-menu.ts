/**
 * The site header's menu: ONE config for the desktop bar and the mobile drill-down, so the two cannot drift.
 *
 * Layout (operator-approved design, 2026-12-16): `Solutions`, `Built for you` and `Resources` open panels, `Pricing`
 * is a plain link. A panel is groups of links (a bold title and a one-line description each), an optional "see all"
 * link and a footer strip of plain links. The mobile drawer renders the same panels as sub-screens.
 *
 * Every label and line is a catalog KEY, resolved by the component that renders it (SiteNav.astro, on the server),
 * so the header carries no copy of its own. Lines reuse text the site already has (a solution's label and blurb, a
 * persona's tagline, a page's own subtitle) wherever one exists; only the docs categories and a few labels are new.
 *
 * Nothing here reaches the browser: the header is server-rendered HTML, and its script (scripts/site-nav.ts)
 * reads the DOM, not this module.
 */
import { CAREERS_SEGMENT, careersOn } from './careers-switch';
import { ACCOUNT_PATH } from './constants';
import { INDUSTRIES_SEGMENT, liveSectors } from './sectors';
import { SOLUTION_PAGES, type SolutionCategory } from './solution-pages';

/** The glyphs a menu row may carry (drawn by NavIcon.astro). */
export type NavIcon = 'terminal' | 'building' | 'briefcase' | 'cpu';

export interface NavLink {
  /** Stable id: the analytics destination and the test handle. */
  id: string;
  href: string;
  labelKey: string;
  /** The one-line description under the title, when the row has one. */
  lineKey?: string;
  icon?: NavIcon;
}

export interface NavGroup {
  id: string;
  headingKey: string;
  items: NavLink[];
}

export type NavPanelId = 'solutions' | 'built-for-you' | 'resources';

export interface NavPanel {
  id: NavPanelId;
  labelKey: string;
  /** `categories`: the wide six-column solutions grid; `columns`: a narrower panel of a few groups. */
  layout: 'categories' | 'columns';
  groups: NavGroup[];
  /** The panel's "see all" link, first in its footer strip and on its mobile sub-screen. */
  seeAll?: NavLink;
  footer: NavLink[];
}

export type NavTopItem = { kind: 'panel'; panel: NavPanel } | { kind: 'link'; link: NavLink };

/** The solution categories in the order the panel and the overview page show them. */
export const SOLUTION_CATEGORY_ORDER: readonly SolutionCategory[] = [
  'dev-env',
  'ransomware',
  'backups',
  'multi-cloud',
  'encryption',
  'defense',
] as const;

/** The solution pages of one category, in config order: `/<lang>/solutions/<slug>`, its label and blurb. */
export function solutionLinks(lang: string, category: SolutionCategory): NavLink[] {
  return Object.entries(SOLUTION_PAGES)
    .filter(([, config]) => config.category === category)
    .map(([slug, config]) => ({
      id: slug,
      href: `/${lang}/solutions/${slug}`,
      labelKey: `pages.solutionPages.${config.contentKey}.label`,
      lineKey: `pages.solutionPages.${config.contentKey}.blurb`,
    }));
}

/** The Industries links: the overview first, then each sector a build may show (sectors.ts order). */
export function industryLinks(lang: string, dev: boolean = import.meta.env.DEV): NavLink[] {
  const sectors = liveSectors(dev);
  if (sectors.length === 0) return [];
  return [
    {
      id: INDUSTRIES_SEGMENT,
      href: `/${lang}/${INDUSTRIES_SEGMENT}`,
      labelKey: 'navigation.industries.overview',
    },
    ...sectors.map(({ slug, key }) => ({
      id: slug,
      href: `/${lang}/${INDUSTRIES_SEGMENT}/${slug}`,
      labelKey: `navigation.industries.sectors.${key}`,
    })),
  ];
}

/** The docs categories the Resources panel lists, each deep-linked into the browse page's filter. */
const DOCS_CATEGORIES = [
  { id: 'tutorials', category: 'Tutorials' },
  { id: 'guides', category: 'Guides' },
  { id: 'concepts', category: 'Concepts' },
  { id: 'reference', category: 'Reference' },
  { id: 'useCases', category: 'Use Cases' },
] as const;

function solutionsPanel(lang: string): NavPanel {
  return {
    id: 'solutions',
    labelKey: 'navigation.solutions',
    layout: 'categories',
    groups: SOLUTION_CATEGORY_ORDER.map((category) => ({
      id: category,
      headingKey: `solutions.categories.${category}`,
      items: solutionLinks(lang, category),
    })),
    seeAll: { id: 'solutions', href: `/${lang}/solutions`, labelKey: 'navigation.seeAllSolutions' },
    footer: [
      { id: 'ai', href: `/${lang}/ai`, labelKey: 'navigation.ai' },
      {
        id: 'disaster-recovery',
        href: `/${lang}/disaster-recovery`,
        labelKey: 'navigation.disasterRecovery',
      },
      {
        id: 'roi-calculator',
        href: `/${lang}/roi-calculator`,
        labelKey: 'navigation.roiCalculator',
      },
      { id: 'why-now', href: `/${lang}/why-now`, labelKey: 'navigation.whyNow' },
    ],
  };
}

function builtForYouPanel(lang: string, dev: boolean): NavPanel {
  const roles: NavLink[] = [
    {
      id: 'for-devops',
      href: `/${lang}/for-devops`,
      labelKey: 'navigation.forDevops',
      lineKey: 'navigation.personas.devops.tagline',
      icon: 'terminal',
    },
    {
      id: 'for-ctos',
      href: `/${lang}/for-ctos`,
      labelKey: 'navigation.forCtos',
      lineKey: 'navigation.personas.cto.tagline',
      icon: 'building',
    },
    {
      id: 'for-ceos',
      href: `/${lang}/for-ceos`,
      labelKey: 'navigation.forCeos',
      lineKey: 'navigation.personas.ceo.tagline',
      icon: 'briefcase',
    },
    {
      id: 'for-ai-agents',
      href: `/${lang}/for-ai-agents`,
      labelKey: 'navigation.forAiAgents',
      lineKey: 'navigation.personas.ai-agent.tagline',
      icon: 'cpu',
    },
  ];
  const industries = industryLinks(lang, dev);
  return {
    id: 'built-for-you',
    labelKey: 'navigation.builtForYou',
    layout: 'columns',
    groups: [
      { id: 'roles', headingKey: 'navigation.groups.byRole', items: roles },
      ...(industries.length > 0
        ? [{ id: 'industries', headingKey: 'navigation.groups.byIndustry', items: industries }]
        : []),
    ],
    footer: [
      { id: 'partners', href: `/${lang}/partners`, labelKey: 'navigation.partners' },
      { id: 'partners-find', href: `/${lang}/partners/find`, labelKey: 'navigation.findPartner' },
      {
        id: 'professional-services',
        href: `/${lang}/professional-services`,
        labelKey: 'footer.productLinks.professionalServices',
      },
      { id: 'contact', href: `/${lang}/contact`, labelKey: 'navigation.contact' },
    ],
  };
}

function resourcesPanel(lang: string, careers: boolean): NavPanel {
  return {
    id: 'resources',
    labelKey: 'navigation.resources',
    layout: 'columns',
    groups: [
      {
        id: 'docs',
        headingKey: 'navigation.docs',
        items: DOCS_CATEGORIES.map(({ id, category }) => ({
          id: `docs-${id}`,
          href: `/${lang}/docs?category=${encodeURIComponent(category)}`,
          labelKey: `documentation.categories.${id}`,
          lineKey: `navigation.resourcesMenu.${id}`,
        })),
      },
      {
        id: 'read',
        headingKey: 'navigation.groups.read',
        items: [
          {
            id: 'blog',
            href: `/${lang}/blog`,
            labelKey: 'navigation.blog',
            lineKey: 'pages.blog.subtitle',
          },
          {
            id: 'changelog',
            href: `/${lang}/changelog`,
            labelKey: 'pages.changelog.title',
            lineKey: 'pages.changelog.subtitle',
          },
          {
            id: 'nis2-directive-summary',
            href: `/${lang}/resources/nis2-directive-summary`,
            labelKey: 'navigation.resourcesMenu.nis2',
            lineKey: 'pages.resourcesNis2Directive.hero.eyebrow',
          },
        ],
      },
      {
        id: 'tool',
        headingKey: 'navigation.groups.getTheTool',
        items: [
          {
            id: 'install',
            href: `/${lang}/install`,
            labelKey: 'navigation.install',
            lineKey: 'pages.install.hero.subtitle',
          },
          {
            id: 'downloads',
            href: `/${lang}/downloads`,
            labelKey: 'navigation.downloads',
            lineKey: 'pages.downloads.meta.description',
          },
        ],
      },
    ],
    seeAll: { id: 'docs', href: `/${lang}/docs`, labelKey: 'navigation.browseAllDocs' },
    footer: [
      { id: 'company', href: `/${lang}/company`, labelKey: 'footer.organizationLinks.company' },
      ...(careers
        ? [
            {
              id: CAREERS_SEGMENT,
              href: `/${lang}/${CAREERS_SEGMENT}`,
              labelKey: 'navigation.workWithUs',
            },
          ]
        : []),
      {
        id: 'newsletter',
        href: `/${lang}/newsletter`,
        labelKey: 'pages.newsletter.breadcrumb.newsletter',
      },
      { id: 'legal', href: `/${lang}/legal-information`, labelKey: 'footer.columns.legal' },
    ],
  };
}

/** The header's top-level items, in bar order. */
export function navMenu(
  lang: string,
  dev: boolean = import.meta.env.DEV,
  careers: boolean = careersOn()
): NavTopItem[] {
  return [
    { kind: 'panel', panel: solutionsPanel(lang) },
    { kind: 'panel', panel: builtForYouPanel(lang, dev) },
    { kind: 'panel', panel: resourcesPanel(lang, careers) },
    {
      kind: 'link',
      link: { id: 'pricing', href: `/${lang}/pricing`, labelKey: 'navigation.pricing' },
    },
  ];
}

/**
 * The "Get started" chooser: the two ways in. The account row goes to the portal (the same href every
 * "Create free account" on the site uses; the region picker takes over on the marketing host), the CLI row to the
 * install page. Shared by the header popover and the /<lang>/get-started page.
 */
export function getStartedChoices(lang: string): NavLink[] {
  return [
    {
      id: 'account',
      href: ACCOUNT_PATH,
      labelKey: 'getStarted.cta.primary',
      lineKey: 'navigation.getStartedMenu.accountLine',
    },
    {
      id: 'install',
      href: `/${lang}/install`,
      labelKey: 'navigation.getStartedMenu.installCli',
      lineKey: 'navigation.getStartedMenu.installLine',
    },
  ];
}

/** Where the signed-in "Dashboard" button and "Log in" go: the portal (the region picker on the marketing host). */
export const DASHBOARD_HREF = ACCOUNT_PATH;
export const LOGIN_HREF = ACCOUNT_PATH;

/** The non-sensitive hint cookie the portal sets while a session exists (presence only; it authorises nothing). */
export const SIGNED_IN_HINT_COOKIE = 'rdc_signed_in';
