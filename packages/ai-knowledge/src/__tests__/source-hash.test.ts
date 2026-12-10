import { describe, expect, it } from 'vitest';
import { normalizeSource } from '../source-hash.js';

const F = 'packages/cli/src/commands/x.ts';
const BODY =
  "\nexport const cmd = new Option('--force', 'Skip the prompt');\nconsole.log(a, b, T, z);\n";
const BASE = `/** header */\nimport { b, a } from './x.js';\nimport type { T } from './t.js';\n\nimport z from 'zz';\n${BODY}`;
const n = (src: string, file = F): string => normalizeSource(file, src);

describe('normalizeSource', () => {
  it('ignores the order of the leading imports', () => {
    const sorted = `/** header */\nimport z from 'zz';\nimport type { T } from './t.js';\nimport { b, a } from './x.js';\n${BODY}`;
    expect(n(sorted)).toBe(n(BASE));
  });

  it('ignores the order and wrapping of names inside braces', () => {
    const wrapped = `/** header */\nimport {\n  a,\n  b,\n} from './x.js';\nimport type { T } from './t.js';\nimport z from 'zz';\n${BODY}`;
    expect(n(wrapped)).toBe(n(BASE));
  });

  it('treats a merged import and an inline type the same as split ones', () => {
    const split = `import { a } from './x.js';\nimport type { T } from './x.js';\n${BODY}`;
    const merged = `import { a, type T } from './x.js';\n${BODY}`;
    expect(n(merged)).toBe(n(split));
  });

  it('keeps the import set: an added, dropped or retargeted import moves the text', () => {
    expect(n(BASE.replace("import z from 'zz';\n", ''))).not.toBe(n(BASE));
    expect(n(BASE.replace('{ b, a }', '{ b, a, c }'))).not.toBe(n(BASE));
    expect(n(BASE.replace("'zz'", "'yy'"))).not.toBe(n(BASE));
    expect(n(BASE.replace('import type { T }', 'import { T }'))).not.toBe(n(BASE));
  });

  it('keeps every byte below the import block', () => {
    expect(n(BASE.replace("'Skip the prompt'", "'Skip the confirmation prompt'"))).not.toBe(
      n(BASE)
    );
    expect(n(BASE.replace("'--force'", "'--yes'"))).not.toBe(n(BASE));
    expect(n(BASE.replace("');\nconsole", "');\n\nconsole"))).not.toBe(n(BASE));
  });

  it('keeps the header above the imports', () => {
    expect(n(BASE.replace('header', 'other'))).not.toBe(n(BASE));
  });

  it('does not move an import across a side-effect import', () => {
    const before = `import { a } from './a.js';\nimport './polyfill.js';\nimport { b } from './b.js';\n${BODY}`;
    const after = `import { b } from './b.js';\nimport './polyfill.js';\nimport { a } from './a.js';\n${BODY}`;
    expect(n(after)).not.toBe(n(before));
  });

  it('stops at the first statement that is not an import', () => {
    const late = `import { a } from './a.js';\nconst s = \`\nimport { q } from 'q';\nimport { p } from 'p';\n\`;\n`;
    const swapped = `import { a } from './a.js';\nconst s = \`\nimport { p } from 'p';\nimport { q } from 'q';\n\`;\n`;
    expect(n(swapped)).not.toBe(n(late));
  });

  it('hashes a file that is not a script as it is', () => {
    const md = "import { b, a } from 'x';\n";
    expect(normalizeSource('docs/x.md', md)).toBe(md);
  });
});
