import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveDocBody } from '../../utils/resolve-doc-body';

const route = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

// Astro routes cannot be imported under this vitest config, so the shared helper is exercised directly and the routes are read as source.
describe('raw docs routes serve resolved text (ruling R60: one command reference page)', () => {
  it('resolves a generated page placeholder to the locale text', () => {
    const out = resolveDocBody(
      'Label: {{t:cliReference.cardLabels.questions}}',
      'en',
      'en/cli-application'
    );
    expect(out).toBe('Label: Questions this command answers');
    expect(out).not.toContain('{{t:');
  });

  it('resolves per locale', () => {
    expect(resolveDocBody('{{t:cliReference.cardLabels.for}}', 'de', 'de/cli-application')).toBe(
      'Geeignet für'
    );
    // A command text is English on every page.
    expect(resolveDocBody('{{t:cli.options.force}}', 'de', 'de/cli-application')).toBe(
      resolveDocBody('{{t:cli.options.force}}', 'en', 'en/cli-application')
    );
  });

  it('refuses a placeholder without a text', () => {
    expect(() => resolveDocBody('{{t:cliReference.noSuchText}}', 'en', 'x')).toThrow('noSuchText');
  });

  it('leaves text without placeholders alone', () => {
    expect(resolveDocBody('plain `code`', 'en', 'x')).toBe('plain `code`');
  });

  it.each([
    '../[lang]/docs/[slug].md.ts',
    '../[lang]/docs/[slug].txt.ts',
    '../llms-full.txt.ts',
    '../docs-markdown.zip.ts',
  ])('%s resolves bodies and has no exclusion list', (rel) => {
    const src = route(rel);
    expect(src).toContain('resolveDocBody(');
    expect(src).not.toMatch(/EXCLUDED_(BASE_)?SLUGS/);
  });

  it('llms.txt links the single page and its command anchors, with no exclusion', () => {
    const src = route('../llms.txt.ts');
    expect(src).not.toMatch(/EXCLUDED_(BASE_)?SLUGS/);
    expect(src).toContain('cli-application.md#');
    expect(src).not.toContain('/docs/commands/');
  });
});
