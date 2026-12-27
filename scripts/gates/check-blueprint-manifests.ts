#!/usr/bin/env tsx
/**
 * check:ci-blueprint-manifests: every app package under packages/cli/blueprints is whole, and each of its images is watched.
 *
 * ---- gate ----
 * step: Blueprint manifests
 * needs: node
 * selftest: true
 * why: an app package is installed on machines as it stands, so a broken manifest or an image nobody watches reaches people
 * ---- end gate ----
 *
 * It refuses a manifest the schema refuses, a folder name that differs from the name of the app, two packages with one name, an image without an exact release and a digest, an image that no docker entry of .ci/config/pins.json watches, and a fixed file that is missing or that no block names.
 *
 * A package without `testedOn` is no failure. packages/cli/scripts/embed-templates.ts embeds it as not offered, and this gate prints which ones those are.
 *
 * Usage: npx tsx scripts/gates/check-blueprint-manifests.ts [--selftest]
 */

import fs from 'node:fs';
import path from 'node:path';
// Source import (not @rediacc/shared dist), so the gate judges the present schema even when packages/shared has not been built.
import {
  type Blueprint,
  blueprintSchema,
  blueprintSlug,
} from '../../packages/shared/src/blueprint/manifest.js';
import {
  type ControlCase,
  controlRecorder,
  refuseIfEmpty,
  selftestThenControls,
} from '../lib/controls.js';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';
import { loadRegistry, type PinEntry, siteMatches } from '../lib/pins/registry.js';

const PACKAGES = 'packages/cli/blueprints';
const ROOT = path.resolve(import.meta.dirname, '..', '..');

interface Package {
  folder: string;
  /** The text of blueprint.json, or undefined when there is none. */
  manifest?: string;
  /** Every other file, relative to the folder. */
  files: string[];
}

/** An exact release has at least two numbers: "7.2.0-apache" and "cli-3.0.1", not "latest" and not "2". */
const EXACT_RELEASE = /:[^:@/]*\d+\.\d+[^:@/]*@/;

function imageFindings(manifest: string, file: string, image: string, pins: PinEntry[]): string[] {
  const [release, digest] = image.split('@');
  if (!EXACT_RELEASE.test(image)) {
    return [`the image ${release} names no exact release, so its tag can move to another one`];
  }
  const sites = pins
    .filter((entry) => entry.kind === 'leaf' && entry.driver === 'docker')
    .map((entry) => entry.sites.filter((site) => site.repo === '.' && site.file === file));
  const holds = (role: string, value: string) => (own: PinEntry['sites']) =>
    own.some(
      (site) => site.role === role && siteMatches(site, manifest).some((hit) => hit.value === value)
    );
  // One entry has to hold both, since a bump moves the tag and the digest of one entry together.
  return sites.some((own) => holds('version', release)(own) && holds('digest', digest)(own))
    ? []
    : [
        `no docker entry of .ci/config/pins.json has a version site and a digest site for the image ${release} in this file, so nobody hears when it is old`,
      ];
}

const imagesOf = (blueprint: Blueprint): string[] => [
  ...new Set(
    blueprint.blocks.flatMap((block) => ('image' in block && block.image ? [block.image] : []))
  ),
];

const fixedFilesOf = (blueprint: Blueprint): Set<string> =>
  new Set(
    blueprint.blocks.flatMap((block) =>
      'files' in block ? (block.files ?? []).map((file) => `files/${file.file}`) : []
    )
  );

/** The manifest, or the reasons why it is none. */
function readManifest(text: string | undefined): Blueprint | string[] {
  if (text === undefined) return ['there is no blueprint.json'];
  let source: unknown;
  try {
    source = JSON.parse(text);
  } catch (error) {
    return [`blueprint.json is no JSON: ${(error as Error).message}`];
  }
  const result = blueprintSchema.safeParse(source);
  if (result.success) return result.data;
  return result.error.issues.map((issue) =>
    issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
  );
}

function packageFindings(
  { folder, manifest = '', files }: Package,
  blueprint: Blueprint,
  pins: PinEntry[]
): string[] {
  const slug = blueprintSlug(blueprint.name);
  const named = fixedFilesOf(blueprint);
  return [
    ...(slug === folder ? [] : [`the folder of "${blueprint.name}" has to be named ${slug}`]),
    ...imagesOf(blueprint).flatMap((image) =>
      imageFindings(manifest, `${PACKAGES}/${folder}/blueprint.json`, image, pins)
    ),
    ...[...named].filter((file) => !files.includes(file)).map((file) => `${file} is missing`),
    ...files.filter((file) => !named.has(file)).map((file) => `no block names ${file}`),
  ];
}

interface Verdict {
  findings: string[];
  /** Folders of sound packages without a live test. */
  untested: string[];
}

export function judge(packages: Package[], pins: PinEntry[]): Verdict {
  const verdict: Verdict = { findings: [], untested: [] };
  const names = new Map<string, string>();
  for (const one of packages) {
    const blueprint = readManifest(one.manifest);
    const found = Array.isArray(blueprint) ? blueprint : packageFindings(one, blueprint, pins);
    if (!Array.isArray(blueprint)) {
      const slug = blueprintSlug(blueprint.name);
      const other = names.get(slug);
      if (other) found.push(`the package ${other} has the same name "${blueprint.name}"`);
      names.set(slug, one.folder);
      if (!blueprint.testedOn) verdict.untested.push(one.folder);
    }
    verdict.findings.push(...found.map((text) => `${PACKAGES}/${one.folder}: ${text}`));
  }
  return verdict;
}

function readPackages(root: string): Package[] {
  const base = path.join(root, PACKAGES);
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name: folder }) => {
      const dir = path.join(base, folder);
      const files = fs
        .readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter((entry) => !entry.isDirectory())
        .map((entry) =>
          path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')
        );
      const manifest = files.includes('blueprint.json')
        ? fs.readFileSync(path.join(dir, 'blueprint.json'), 'utf8')
        : undefined;
      return { folder, manifest, files: files.filter((file) => file !== 'blueprint.json') };
    })
    .sort((a, b) => a.folder.localeCompare(b.folder));
}

const DIGEST = `sha256:${'a'.repeat(64)}`;
const IMAGE = `example/app:1.2.3@${DIGEST}`;

/** The smallest sound package: one web page, one kept folder, one fixed file. */
const manifestWith = (change: object = {}, image = IMAGE): string =>
  JSON.stringify(
    {
      name: 'Example App',
      does: 'Shows a page',
      saidAs: [],
      kind: 'web',
      needs: { memoryGb: 1, diskGb: 1, domain: 'useful' },
      asks: [],
      answers: {
        image: 'example/app',
        image_by: 'maker',
        reach: 'web_only',
        web_port: 8080,
        ports: [],
        database: ['none'],
        helpers: [],
        data: ['/data'],
        first_admin: 'no_admin',
        signup_open: 'no',
        public_address: 'not_needed',
        memory: '1gb',
        accept_licence: 'no',
        buy_licence: 'no',
        needs_mail: 'no',
        extra_rights: 'no',
        needs_graphics_card: 'no',
        names: {},
      },
      blocks: [
        {
          use: 'web',
          id: 'app',
          image,
          port: 8080,
          public: true,
          kept: [{ folder: 'app', in: '/data' }],
          files: [{ file: 'app.conf', in: '/etc/app.conf' }],
        },
        { use: 'health', program: 'app', withinSeconds: 60, command: ['true'] },
      ],
      firstAdmin: { how: 'no_admin' },
      undo: ['remove-repository'],
      ...change,
    },
    null,
    2
  );

const leafFor = (folder: string, roles = ['version', 'digest']): PinEntry => {
  const matches: Record<string, string> = {
    version: '"image": "(?<value>example/app:\\d[^@"]*)@sha256:[0-9a-f]{64}"',
    digest: '"image": "example/app:\\d[^@"]*@(?<value>sha256:[0-9a-f]{64})"',
  };
  return {
    id: `blueprint:${folder}.app`,
    kind: 'leaf',
    driver: 'docker',
    sites: roles.map((role) => ({
      repo: '.',
      file: `${PACKAGES}/${folder}/blueprint.json`,
      role,
      expect: 1,
      match: matches[role],
    })),
  } as unknown as PinEntry;
};

function controls(): ControlCase[] {
  const { cases, check } = controlRecorder();
  const sound = (change: Partial<Package> = {}): Package => ({
    folder: 'example-app',
    manifest: manifestWith(),
    files: ['files/app.conf'],
    ...change,
  });
  const pins = [leafFor('example-app')];
  const refuses = (name: string, packages: Package[], part: string, watched = pins) => {
    const { findings } = judge(packages, watched);
    check(
      name,
      findings.some((text) => text.includes(part)),
      `got ${JSON.stringify(findings)}`
    );
  };

  const good = judge([sound()], pins);
  check(
    'CONTROL: a sound package has no finding',
    good.findings.length === 0,
    good.findings.join('; ')
  );
  check('a package without testedOn is named as untested, not refused', good.untested.length === 1);
  const testedOn = { version: '1.0.0', date: '2026-01-01' };
  const tested = judge([sound({ manifest: manifestWith({ testedOn }) })], pins);
  check(
    'an old testedOn is no failure either',
    tested.findings.length === 0 && tested.untested.length === 0
  );

  refuses(
    'a floating tag without a digest',
    [sound({ manifest: manifestWith({}, 'example/app:latest') })],
    'digest'
  );
  for (const tag of [
    'example/app:latest',
    'example/app:2',
    'example/app',
    'registry.example.com:5000/app',
  ]) {
    refuses(
      `the floating ${tag} with a digest`,
      [sound({ manifest: manifestWith({}, `${tag}@${DIGEST}`) })],
      'names no exact release'
    );
  }
  refuses('an image nobody watches', [sound()], 'pins.json', []);
  refuses('an entry for the same image in another package', [sound()], 'pins.json', [
    leafFor('other'),
  ]);
  refuses('an entry that watches the tag alone', [sound()], 'pins.json', [
    leafFor('example-app', ['version']),
  ]);
  refuses(
    'a manifest the schema refuses',
    [sound({ manifest: manifestWith({ undo: [] }) })],
    'undo'
  );
  refuses('an unknown field', [sound({ manifest: manifestWith({ note: 'x' }) })], 'note');
  refuses('a text that is no JSON', [sound({ manifest: '{' })], 'no JSON');
  refuses('a folder without a manifest', [sound({ manifest: undefined })], 'no blueprint.json');
  refuses('a folder with another name', [sound({ folder: 'other' })], 'named example-app', [
    leafFor('other'),
  ]);
  refuses('a missing fixed file', [sound({ files: [] })], 'files/app.conf is missing');
  refuses(
    'a file no block names',
    [sound({ files: ['files/app.conf', 'files/old.conf'] })],
    'no block names files/old.conf'
  );
  refuses(
    'two packages with one name',
    [sound(), sound({ folder: 'second', manifest: manifestWith({ name: 'Example app' }) })],
    'same name',
    [...pins, leafFor('second')]
  );
  return cases;
}

function main(): number {
  if (selftestThenControls('check:ci-blueprint-manifests', 'Controls:', controls)) return 0;
  const packages = refuseIfEmpty(
    readPackages(ROOT),
    `folders in ${PACKAGES}`,
    'The app packages live there; look whether the folder was moved.'
  );
  const { findings, untested } = judge(packages, loadRegistry().entries);
  for (const finding of findings) console.error(`✗ ${finding}`);
  if (findings.length > 0) return 1;
  console.log(`✓ ${packages.length} app package(s) are whole, and every image is watched.`);
  for (const folder of untested) {
    console.log(`  ${folder} was not tested on a machine yet and is embedded as not offered.`);
  }
  return 0;
}

exitWithMainIfEntryPoint(import.meta.filename, main);
