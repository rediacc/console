/** What the scripts of every page load at once, and what waits until somebody asks for it. */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const src = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(`${src}${path}`, 'utf8');
/** The modules a file imports when it loads; types and `import()` cost nothing then. */
const atOnce = (path: string) =>
  [...read(path).matchAll(/^import (?!type\b)[^;]*?'([^']+)';/gm)].map((m) => m[1]);

describe('the consent window', () => {
  it('is loaded when it has to be shown, by the first question or by the button of the footer', () => {
    const script = read('scripts/consent.ts');
    expect(atOnce('scripts/consent.ts')).not.toContain('./consent-window');
    expect(script).toContain("import('./consent-window')");
    expect(script).toContain('if (current.ask && !toolFree) void open(null);');
    expect(script).toContain("closest?.<HTMLElement>('[data-consent-open]')");
  });

  it('decides nothing about the tools: an answer goes back to the script that runs them', () => {
    expect(read('scripts/consent-window.ts')).not.toMatch(/zaraz|document\.cookie|fetch\(/);
  });
});

describe('the words lit up in a tutorial video', () => {
  it('reach only the help pages', () => {
    expect(atOnce('components/TutorialVideoPlayer.tsx')).not.toContain('./tutorial-video/captions');
    expect(atOnce('scripts/tutorial-video-mount.ts')).not.toContain(
      '../components/tutorial-video/captions'
    );
    const withCaptions = (readdirSync(src, { recursive: true }) as string[]).filter(
      (file) => file.endsWith('.astro') && read(file).includes('tutorial-video-captions.ts')
    );
    expect(withCaptions).toEqual(['layouts/DocsLayout.astro']);
  });

  it('are handed to the player when the page has them', async () => {
    const render = vi.fn();
    vi.doMock('react-dom/client', () => ({ createRoot: () => ({ render }) }));
    vi.doMock('../tutorial-video-styles', () => ({ ensurePlayerStyles: () => Promise.resolve() }));
    vi.doMock('../../components/TutorialVideoPlayer', () => ({ default: () => null }));
    const { mountPlayers } = await import('../tutorial-video-mount');
    const mount = () => ({ dataset: { lang: 'en' } }) as unknown as HTMLElement;
    const captions = () => render.mock.calls.at(-1)?.[0].props.captions;
    await mountPlayers([mount()]);
    expect(captions()).toBeUndefined();
    await import('../tutorial-video-captions');
    await mountPlayers([mount()]);
    expect(captions()).toHaveProperty('bindCaptionOverlay');
  });
});

describe('the islands', () => {
  /** Tags of React components that start in the browser, in every page and layout. */
  const mounted = (readdirSync(src, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.astro'))
    .flatMap((file) =>
      [...read(file).matchAll(/<([A-Z]\w+)\b(?:[^>{]|\{[^}]*\})*\bclient:\w+[^>]*>/g)].map((m) => ({
        file,
        name: m[1],
        tag: m[0],
      }))
    );

  it('that translate are told the language of their page: the browser holds no other one', () => {
    const translating = mounted.filter(({ file, name }) => {
      const from = new RegExp(`import ${name} from '([^']+)'`).exec(read(file))?.[1];
      if (!from) return false;
      const path = fileURLToPath(
        new URL(`${from.replace(/\.tsx$/, '')}.tsx`, `file://${src}${file}`)
      );
      return /use(?:Route)?Translation\(|\blang: Language;/.test(readFileSync(path, 'utf8'));
    });
    expect(translating.length).toBeGreaterThan(10);
    for (const { file, tag } of translating) expect(tag, file).toMatch(/\blang=/);
  });
});

describe('the script of every page', () => {
  it('leaves the forms alone: they are islands with a check of their own', () => {
    expect(read('../public/scripts/main.js')).not.toMatch(/submit|validate|\.form/);
  });
});
