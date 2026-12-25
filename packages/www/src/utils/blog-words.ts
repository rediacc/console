/**
 * The words around a blog post: its category, its tags and its dates, in the language of the page. In a post they are
 * identifiers, the same English ones in every language, as with the help pages (docs-categories.ts); `content.config.ts`
 * takes no other value, so none can reach a reader without a name.
 */
import { dateTag } from '@rediacc/shared/i18n/types';

export const BLOG_CATEGORIES = [
  'tutorial',
  'announcement',
  'guide',
  'case-study',
  'scenario',
  'other',
] as const;

/** Names of products and standards, written alike in every language. */
const NAMES = {
  cli: 'CLI',
  cve: 'CVE',
  docker: 'Docker',
  java: 'Java',
  kubernetes: 'Kubernetes',
  mcp: 'MCP',
  nginx: 'nginx',
  nis2: 'NIS2',
  php: 'PHP',
  sre: 'SRE',
} as const;

/** Identifier -> translation key. A word that the help pages have already is the same word here. */
const KEYS = {
  'ai-agents': 'documentation.tags.aiAgents',
  compliance: 'documentation.tags.compliance',
  migration: 'documentation.tags.migration',
  security: 'documentation.tags.security',
  storage: 'documentation.tags.storage',
  tutorial: 'pages.blog.words.tutorial',
  announcement: 'pages.blog.words.announcement',
  guide: 'pages.blog.words.guide',
  'case-study': 'pages.blog.words.caseStudy',
  scenario: 'pages.blog.words.scenario',
  other: 'pages.blog.words.other',
  benchmarks: 'pages.blog.words.benchmarks',
  'buyer-guide': 'pages.blog.words.buyerGuide',
  'code-review': 'pages.blog.words.codeReview',
  cost: 'pages.blog.words.cost',
  'disaster-recovery': 'navigation.disasterRecovery',
  'dr-testing': 'pages.blog.words.recoveryTests',
  effectiveness: 'pages.blog.words.effectiveness',
  'incident-reporting': 'pages.blog.words.incidentReporting',
  'mid-market': 'pages.blog.words.midMarket',
  monitoring: 'pages.blog.words.monitoring',
  performance: 'pages.blog.words.performance',
  policy: 'pages.blog.words.policy',
  postmortem: 'pages.blog.words.postmortem',
  safety: 'pages.blog.words.safety',
  'self-hosted': 'pages.blog.words.selfHosted',
  sovereignty: 'pages.blog.words.sovereignty',
  'supply-chain': 'pages.blog.words.supplyChain',
  welcome: 'pages.blog.words.welcome',
} as const;

export type BlogWord = keyof typeof NAMES | keyof typeof KEYS;
export const BLOG_WORDS = [...Object.keys(NAMES), ...Object.keys(KEYS)] as [
  BlogWord,
  ...BlogWord[],
];

const has = <T extends object>(map: T, word: PropertyKey): word is keyof T =>
  Object.hasOwn(map, word);

/** The name of a category or a tag, from the translator of the page. */
export const makeBlogWord =
  (t: (key: string) => string) =>
  (word: BlogWord): string =>
    has(NAMES, word) ? NAMES[word] : t(KEYS[word]);

/** The day of a post. The front matter holds a day without a time, which is midnight in UTC. */
export const postDay = (
  value: string | Date,
  lang: string,
  month: 'short' | 'long' = 'long'
): string =>
  new Intl.DateTimeFormat(dateTag(lang === 'en' ? 'en-US' : lang), {
    ...{ year: 'numeric', month, day: 'numeric' },
    timeZone: 'UTC',
  }).format(new Date(value));
