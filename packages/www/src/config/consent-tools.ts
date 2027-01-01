/**
 * The tools of other providers that need the visitor's consent. All run in Cloudflare's tag management (Zaraz).
 *
 * consent-tools.json says which are on, for what purpose, and the version of the question. With none on, nothing is
 * asked, no tag manager is loaded and no page names a tool. No identifier is needed here or in a page: the identifiers
 * are entered in the tag manager by .ci/rediacc_ci/ops/zaraz_config.py.
 */
import list from './consent-tools.json' with { type: 'json' };

export type ConsentCategory = 'statistics' | 'advertising';
export type ConsentToolId = keyof typeof list.tools;

export interface ConsentTool {
  id: ConsentToolId;
  code: string;
  category: ConsentCategory;
  name: string;
  /** The provider as the window names it. */
  provider: string;
  /** Where the visitor's browser itself sends requests; everything else goes from Cloudflare's servers. */
  hosts: readonly string[];
}

const FACTS: Record<ConsentToolId, Pick<ConsentTool, 'name' | 'provider' | 'hosts'>> = {
  ga4: { name: 'Google Analytics 4', provider: 'Google', hosts: [] },
  googleAds: {
    name: 'Google Ads',
    provider: 'Google',
    hosts: [
      'https://www.googleadservices.com',
      'https://googleads.g.doubleclick.net',
      'https://www.google.com',
    ],
  },
  linkedin: {
    name: 'LinkedIn Insight Tag',
    provider: 'LinkedIn',
    hosts: ['https://px.ads.linkedin.com'],
  },
  meta: { name: 'Meta Pixel', provider: 'Meta', hosts: [] },
};

export interface ConsentList {
  version: number;
  tools: Record<ConsentToolId, { on: boolean; category: string; code: string }>;
}

function isCategory(value: string): value is ConsentCategory {
  return value === 'statistics' || value === 'advertising';
}

/** Every tool of the list, on or off. A purpose the window does not know refuses the build. */
export function toolsOf(source: ConsentList): (ConsentTool & { on: boolean })[] {
  return (Object.keys(FACTS) as ConsentToolId[]).map((id) => {
    const { on, category, code } = source.tools[id];
    if (!isCategory(category)) throw new Error(`consent-tools.json: ${id} has no known category`);
    return { id, on, category, code, ...FACTS[id] };
  });
}

export const CONSENT_VERSION: number = list.version;
export const CONSENT_TOOLS: readonly ConsentTool[] = toolsOf(list);

/** The tools that are on. */
export function activeTools(source: ConsentList = list): ConsentTool[] {
  return toolsOf(source).filter((tool) => tool.on);
}

export function toolCodes(tools: readonly ConsentTool[]): string {
  return tools.map((tool) => tool.code).join('');
}

/** The hosts `connect-src` needs for these tools. */
export function toolHosts(tools: readonly ConsentTool[]): string[] {
  return [...new Set(tools.flatMap((tool) => tool.hosts))];
}
