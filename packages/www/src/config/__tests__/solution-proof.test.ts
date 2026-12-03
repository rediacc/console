import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOLUTION_PAGES } from '../solution-pages';

const WWW_ROOT = resolve(__dirname, '../../..');
const EN = JSON.parse(readFileSync(resolve(WWW_ROOT, 'src/i18n/translations/en.json'), 'utf8')) as {
  pages: { solutionPages: Record<string, { proof?: { items?: ProofItem[] } }> };
};

interface ProofItem {
  value: string;
  label: string;
  methodLabel: string;
  methodologyHref: string;
}

/** A methodology href resolves when it names an existing English blog post or docs page. */
function resolvesToContent(href: string): boolean {
  const m = /^\/(blog|docs)\/([a-z0-9][a-z0-9-]*)$/.exec(href);
  if (!m) return false;
  const dir = resolve(WWW_ROOT, 'src/content', m[1], 'en');
  return ['md', 'mdx'].some((ext) => existsSync(resolve(dir, `${m[2]}.${ext}`)));
}

const withProof = Object.entries(EN.pages.solutionPages).filter(([, c]) => c.proof);

describe('measured proof section', () => {
  it('is populated for at least one page (the check below is not vacuous)', () => {
    expect(withProof.length).toBeGreaterThan(0);
  });

  it('resolves every methodologyHref in en.json to an existing blog or docs route', () => {
    const broken: string[] = [];
    for (const [key, content] of withProof) {
      for (const item of content.proof?.items ?? []) {
        if (!resolvesToContent(item.methodologyHref))
          broken.push(`${key}: ${item.methodologyHref}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('control: a missing post, a bare slug and an external url do not resolve', () => {
    expect(resolvesToContent('/blog/this-post-does-not-exist')).toBe(false);
    expect(resolvesToContent('fork-a-running-kubernetes-cluster')).toBe(false);
    expect(resolvesToContent('https://example.com/blog/fork-a-running-kubernetes-cluster')).toBe(
      false
    );
    expect(resolvesToContent('/blog/fork-a-running-kubernetes-cluster')).toBe(true);
  });

  it('gives every item a value, a label, a method label and at most three items per page', () => {
    for (const [key, content] of withProof) {
      const items = content.proof?.items ?? [];
      expect(items.length, key).toBeGreaterThan(0);
      expect(items.length, key).toBeLessThanOrEqual(3);
      for (const item of items) {
        expect(item.value.trim(), key).not.toBe('');
        expect(item.label.trim(), key).not.toBe('');
        expect(item.methodLabel.trim(), key).not.toBe('');
      }
    }
  });

  it('renders the section only for pages whose config lists it, and lists it only where content exists', () => {
    const configured = Object.values(SOLUTION_PAGES)
      .filter((p) => p.sections.includes('proof'))
      .map((p) => p.contentKey)
      .sort();
    const authored = withProof.map(([key]) => key).sort();
    expect(configured).toEqual(authored);
  });
});
