import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Every account Worker config aliases zod to the one private/account copy, so the bundle holds a single zod
 * and the Worker does not build two schema sets at startup (Cloudflare 10021, review 86919c88.1).
 */
const ALIAS = '"zod" = "../../private/account/node_modules/zod/index.js"';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const configs = readdirSync(dir)
  .filter((f) => /^wrangler.*\.toml$/.test(f))
  .sort();

describe('account wrangler configs alias zod', () => {
  it('finds the six region and bench configs', () => {
    expect(configs).toEqual([
      'wrangler.asia.toml',
      'wrangler.bench-asia.toml',
      'wrangler.bench-eu.toml',
      'wrangler.bench-us.toml',
      'wrangler.eu.toml',
      'wrangler.us.toml',
    ]);
  });

  it.each(configs)('%s carries the zod alias under [alias]', (file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    const section = text.split(/^\[alias\]\s*$/m)[1]?.split(/^\[/m)[0] ?? '';
    expect(section.split('\n')).toContain(ALIAS);
  });
});
