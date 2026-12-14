#!/usr/bin/env tsx
/**
 * Writes the textless diagrams that are drawn from visual-kit scene files (agent plan "one visual system", step 3).
 *
 * Each `src/scenes/<group>/<diagram-id>.ts` exports `scene: Scene` (@rediacc/account-ui/visual-kit). The build
 * validates it with the kit's validate() (any issue fails the build), renders the settled frame with
 * frame(scene) and react-dom/server, and writes the picture alone to src/assets/images/diagrams/<diagram-id>.svg with
 * the root DiagramFigure inlines today (the same attributes build-diagrams.mjs writes). The picture paints from the
 * kit roles, `var(--vk-<role>,var(--run-<token>))`, which the `.rdui` root declares in light and dark
 * (tokens.generated.css, imported by DiagramFigure), so the SVG follows the theme and must stay inline.
 *
 * Pictures hold no text (operator ruling L4): a scene with labels fails. Its words (alt, legend) live in the catalog,
 * visual.diagrams.<key>. Files named `_*.ts` under src/scenes are shared helpers, not scenes. build-diagrams.mjs skips
 * every id this build owns (its SCENE_OWNED set reads the same folder).
 *
 * Usage (from packages/www, so tsx reads its tsconfig paths):
 *   npx tsx scripts/build-scenes.ts            write every scene's SVG
 *   npx tsx scripts/build-scenes.ts --check    exit 1 if any scene is invalid or its SVG is missing or stale
 *   npx tsx scripts/build-scenes.ts --report   print { id, group, issues, figures, legend }[] as JSON (tests)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { frame, type Issue, type Scene, validate } from '@rediacc/account-ui/visual-kit';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// The kit's .tsx files sit outside this package's tsconfig, so tsx compiles their JSX with the classic transform
// (React.createElement); the kit reads React from the global scope here. A kit `@jsxImportSource` pragma would
// make this unnecessary.
(globalThis as { React?: typeof React }).React = React;

const WWW = path.resolve(import.meta.dirname, '..');
export const SCENES_DIR = path.join(WWW, 'src/scenes');
export const OUT_DIR = path.join(WWW, 'src/assets/images/diagrams');

export interface SceneFile {
  group: string;
  id: string;
  file: string;
}

/** Every scene file, sorted (group, then id), so the output order never depends on the file system. */
export function sceneFiles(dir: string = SCENES_DIR): SceneFile[] {
  if (!existsSync(dir)) return [];
  const out: SceneFile[] = [];
  for (const group of readdirSync(dir, { withFileTypes: true })) {
    if (!group.isDirectory() || group.name.startsWith('_') || group.name.startsWith('.')) continue;
    for (const f of readdirSync(path.join(dir, group.name), { withFileTypes: true })) {
      if (!f.isFile() || !f.name.endsWith('.ts') || f.name.startsWith('_')) continue;
      out.push({
        group: group.name,
        id: f.name.slice(0, -'.ts'.length),
        file: path.join(dir, group.name, f.name),
      });
    }
  }
  return out.sort((a, b) =>
    a.group === b.group ? a.id.localeCompare(b.id) : a.group.localeCompare(b.group)
  );
}

/** The build's own rules, on top of the kit's validate(). */
export function buildIssues(scene: Scene, file: SceneFile): Issue[] {
  const out: Issue[] = [];
  const add = (message: string) =>
    out.push({ rule: 'ref', at: `${file.group}/${file.id}`, message });
  if (scene.id !== file.id) add(`scene id "${scene.id}" differs from its file name "${file.id}"`);
  if (scene.labels.length > 0 || (scene.narrow?.labels.length ?? 0) > 0)
    add(
      'a diagram holds no text (operator ruling L4): move labels to visual.diagrams.<key>.legend'
    );
  if (scene.narrow) add('a static diagram has one layout; drop `narrow`');
  if (scene.timeline.length > 0)
    add('a static diagram has no timeline; it draws the settled frame');
  return out;
}

const ROOT_ATTRS =
  'xmlns="http://www.w3.org/2000/svg" width="1200" height="675" fill="none" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true" focusable="false" style="display:block;width:100%;height:auto"';

/** The settled frame as a standalone SVG: the kit's picture without its HTML wrapper, legend and description. */
export function renderScene(scene: Scene): string {
  const html = renderToStaticMarkup(frame(scene));
  const svgs = html.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/g) ?? [];
  // The kit's legend draws one small <svg> per item after the picture; the picture is the first one.
  const picture = svgs[0];
  if (!picture) throw new Error(`${scene.id}: frame() drew no <svg>`);
  const inner = picture.replace(/^<svg\b[^>]*>/, '').replace(/<\/svg>$/, '');
  if (/<(?:text|tspan|foreignObject|image|script)\b/i.test(inner))
    throw new Error(`${scene.id}: the picture holds text, an image or a script`);
  return `<svg ${ROOT_ATTRS} viewBox="0 0 ${scene.w} ${scene.h}">${inner}</svg>\n`;
}

export interface SceneResult extends SceneFile {
  issues: Issue[];
  figures: string[];
  legend: Scene['legend'];
  svg: string | undefined;
}

export async function loadScenes(files: SceneFile[] = sceneFiles()): Promise<SceneResult[]> {
  const results: SceneResult[] = [];
  for (const file of files) {
    const mod = (await import(pathToFileURL(file.file).href)) as { scene?: Scene };
    const scene = mod.scene;
    if (!scene) {
      results.push({
        ...file,
        issues: [{ rule: 'ref', at: file.id, message: 'the module exports no `scene`' }],
        figures: [],
        legend: [],
        svg: undefined,
      });
      continue;
    }
    const issues = [...validate(scene), ...buildIssues(scene, file)];
    results.push({
      ...file,
      issues,
      figures: scene.figures ?? [],
      legend: scene.legend,
      svg: issues.length === 0 ? renderScene(scene) : undefined,
    });
  }
  const seen = new Map<string, string>();
  for (const r of results) {
    const other = seen.get(r.id);
    if (other)
      r.issues.push({
        rule: 'ref',
        at: r.id,
        message: `diagram id also drawn by ${other}/${r.id}`,
      });
    seen.set(r.id, r.group);
  }
  return results;
}

async function main(): Promise<number> {
  const mode = process.argv.includes('--check')
    ? 'check'
    : process.argv.includes('--report')
      ? 'report'
      : 'write';
  const results = await loadScenes();
  if (mode === 'report') {
    const report = results.map(({ svg: _svg, file: _file, ...r }) => r);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }
  let failed = 0;
  let stale = 0;
  for (const r of results) {
    for (const i of r.issues) {
      console.error(`${r.group}/${r.id}: [${i.rule}] ${i.at}: ${i.message}`);
      failed++;
    }
    if (!r.svg) continue;
    const out = path.join(OUT_DIR, `${r.id}.svg`);
    const current = existsSync(out) ? readFileSync(out, 'utf8') : undefined;
    if (current === r.svg) continue;
    if (mode === 'check') {
      console.error(`${path.relative(WWW, out)} is ${current === undefined ? 'missing' : 'stale'}`);
      stale++;
    } else writeFileSync(out, r.svg);
  }
  if (results.length === 0) {
    console.error(`no scene files under ${path.relative(WWW, SCENES_DIR)}`);
    return 1;
  }
  if (failed > 0 || stale > 0) {
    if (stale > 0) console.error('run: npx tsx scripts/build-scenes.ts (from packages/www)');
    return 1;
  }
  console.log(
    `${mode === 'check' ? 'checked' : 'wrote'} ${results.length} scene diagram(s) in ${path.relative(WWW, OUT_DIR)}`
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    }
  );
}
