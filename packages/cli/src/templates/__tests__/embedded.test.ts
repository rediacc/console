import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, TEMPLATES } from '../embedded.generated.js';

const PACKAGE = join(import.meta.dirname, '../../..');

/** The files below a folder by their relative path, as the generator takes them. */
function filesIn(dir: string): Record<string, string> {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .map((name) => join(dir, name))
      .filter((file) => statSync(file).isFile() && !file.endsWith('/template.json'))
      .map((file) => [relative(dir, file).replaceAll('\\', '/'), readFileSync(file, 'utf8')])
  );
}

const foldersIn = (dir: string) =>
  readdirSync(join(PACKAGE, dir)).filter((name) => !name.includes('.'));

// rdc ships the generated copy and not the folders, so a repair in a template reaches nobody before the copy has it.
// `npx tsx scripts/embed-templates.ts` in packages/cli writes it.
describe('the templates that rdc carries', () => {
  it.each(foldersIn('templates'))('%s is the one of its folder', (name) => {
    expect(TEMPLATES[name]?.files).toEqual(filesIn(join(PACKAGE, 'templates', name)));
  });

  it.each(foldersIn('blueprints'))('the app package %s is the one of its folder', (name) => {
    const source = JSON.parse(
      readFileSync(join(PACKAGE, 'blueprints', name, 'blueprint.json'), 'utf8')
    );
    expect(JSON.parse(BLUEPRINTS[name]?.manifest ?? 'null')).toMatchObject(source);
    expect(BLUEPRINTS[name]?.files).toEqual(filesIn(join(PACKAGE, 'blueprints', name, 'files')));
  });

  it('are those of the folders and no others', () => {
    expect(new Set(Object.keys(TEMPLATES))).toEqual(new Set(foldersIn('templates')));
    expect(new Set(Object.keys(BLUEPRINTS))).toEqual(new Set(foldersIn('blueprints')));
  });
});
