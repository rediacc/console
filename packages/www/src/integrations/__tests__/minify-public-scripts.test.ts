import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import { minifyClassicScript, PUBLIC_SCRIPTS_DIR } from '../minify-public-scripts';

const scriptsDir = fileURLToPath(
  new URL(`../../../public/${PUBLIC_SCRIPTS_DIR}/`, import.meta.url)
);
const scripts = fs.readdirSync(scriptsDir).filter((name) => name.endsWith('.js'));

type Statement = ReturnType<typeof parseSync>['program']['body'][number];

/** The names one top-level statement declares. */
function declaredNames(node: Statement): string[] {
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    return node.id ? [node.id.name] : [];
  }
  if (node.type !== 'VariableDeclaration') return [];
  return node.declarations.flatMap((d) => (d.id.type === 'Identifier' ? [d.id.name] : []));
}

/** Names a classic script declares at its top level: page globals other scripts can see. */
function topLevelNames(filename: string, code: string): string[] {
  const { program, errors } = parseSync(filename, code, { sourceType: 'script' });
  expect(errors).toEqual([]);
  return program.body.flatMap(declaredNames).sort((a, b) => a.localeCompare(b));
}

describe('minify-public-scripts', () => {
  it('finds the classic scripts BaseLayout loads', () => {
    expect(scripts).toEqual(expect.arrayContaining(['main.js', 'search-hotkey.js', 'tracker.js']));
  });

  it.each(scripts)('%s gets smaller and keeps every top-level name', async (name) => {
    const source = fs.readFileSync(`${scriptsDir}${name}`, 'utf8');
    const code = await minifyClassicScript(name, source);
    expect(Buffer.byteLength(code)).toBeLessThan(Buffer.byteLength(source));
    expect(topLevelNames(name, code)).toEqual(topLevelNames(name, source));
  });

  it('the minified hotkey script still publishes its global and dispatches on Ctrl+K', async () => {
    const source = fs.readFileSync(`${scriptsDir}search-hotkey.js`, 'utf8');
    const code = await minifyClassicScript('search-hotkey.js', source);
    const dispatched: string[] = [];
    let onKeydown: ((event: unknown) => void) | undefined;
    const window: Record<string, unknown> = { plausible: () => {} };
    const context = vm.createContext({
      window,
      navigator: { userAgent: 'Linux' },
      CustomEvent: class {
        constructor(readonly type: string) {}
      },
      document: {
        addEventListener: (_type: string, fn: (event: unknown) => void) => {
          onKeydown = fn;
        },
        dispatchEvent: (event: { type: string }) => dispatched.push(event.type),
      },
    });
    vm.runInContext(code, context);
    // A classic script's top-level `window` is the context's global here, so read it from there.
    expect(window.SEARCH_HOTKEY_EVENT).toBe('search:open');
    onKeydown?.({ ctrlKey: true, key: 'k', preventDefault: () => {} });
    expect(dispatched).toEqual(['search:open']);
  });

  it('a script that does not parse fails loudly rather than shipping unprocessed', async () => {
    await expect(minifyClassicScript('broken.js', 'function (')).rejects.toThrow(/did not minify/);
  });
});
