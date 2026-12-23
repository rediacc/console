/**
 * The type check does not read .astro files, so a name left behind in the script of the quote form or the "Size it"
 * block fails only in the visitor's browser. Each script is given to the compiler alone; only unknown names count.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const TSC = at('../../../../../../node_modules/typescript/bin/tsc');
const FLAGS = '--ignoreConfig --noEmit --noResolve --skipLibCheck --target esnext --module esnext';
const run = promisify(execFile);

/** The compiler's "Cannot find name" lines for a script; its other findings come from the missing imports. */
async function unknownNames(script: string): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'astro-script-'));
  try {
    const file = join(dir, 'script.ts');
    writeFileSync(file, `${script}\nexport {};\n`);
    const args = [TSC, ...FLAGS.split(' '), '--lib', 'esnext,dom,dom.iterable', file];
    const output = await run(process.execPath, args).then(
      ({ stdout }) => stdout,
      (error: { stdout?: string }) => error.stdout ?? ''
    );
    // The imports cannot be found on purpose: without that finding the compiler has not run.
    expect(output).toContain('TS2307');
    return output.match(/Cannot find name '\w+'/g) ?? [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const scriptOf = (name: string) =>
  /<script>\n([\s\S]*?)<\/script>/.exec(readFileSync(at(`../${name}`), 'utf8'))?.[1] ?? '';

describe('the page scripts of the pricing blocks', () => {
  it.each(['PricingCalculator.astro', 'PricingSizeIt.astro'])(
    '%s uses no unknown name',
    async (name) => {
      expect(await unknownNames(scriptOf(name))).toEqual([]);
    },
    60_000
  );

  it('control: a renamed variable is found', async () => {
    const planted = scriptOf('PricingCalculator.astro').replace(
      'const sameTier =',
      'const other ='
    );
    expect(await unknownNames(planted)).toContain("Cannot find name 'sameTier'");
  }, 60_000);
});
