import { describe, expect, it } from 'vitest';
import {
  activeTools,
  CONSENT_TOOLS,
  type ConsentList,
  toolCodes,
  toolHosts,
  toolsOf,
} from '../consent-tools';
import list from '../consent-tools.json' with { type: 'json' };

const only = (...on: string[]): ConsentList => {
  const copy: ConsentList = structuredClone(list);
  for (const [id, tool] of Object.entries(copy.tools)) tool.on = on.includes(id);
  return copy;
};

describe('the list of tools in git', () => {
  it('has all four on (ruling of 2026-12-23), so the window opens', () => {
    expect(toolCodes(activeTools())).toBe('galm');
  });

  it('asks about nothing when none is on', () => {
    expect(activeTools(only())).toEqual([]);
  });

  it('gives exactly the tools that are on', () => {
    expect(activeTools(only('meta')).map((tool) => tool.id)).toEqual(['meta']);
  });

  it('refuses a purpose the window does not know', () => {
    const copy = only('ga4');
    copy.tools.ga4.category = 'marketing';
    expect(() => toolsOf(copy)).toThrow('ga4');
  });

  it('names a host only where the browser itself talks to the provider', () => {
    expect(toolHosts(activeTools(only('ga4', 'meta')))).toEqual([]);
    expect(toolHosts(activeTools())).toContain('https://px.ads.linkedin.com');
  });

  it('has a code of one letter each, used once', () => {
    const codes = CONSENT_TOOLS.map((tool) => tool.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[a-z]$/);
  });
});
