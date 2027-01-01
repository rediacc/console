/**
 * Control for scripts/gen/generate-translation-hashes.ts (`npm run i18n:generate-hashes`).
 *
 * The generator restamped `$meta.sourceCommit` in manifests whose hashes had not changed.
 * Pinned here: (1) a second run with no source change leaves every manifest byte-identical,
 * even when the latest commit moved; (2) changing one www string rewrites only the www manifest;
 * (3) the control: a local `preFix` writer that restamps every time (a stand-in for the old
 * logic, not the old function itself) is run against the same idempotence check and MUST fail it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  generate,
  type LocaleConfig,
  parseSurfaces,
  processLocaleDir,
  writeHashManifest,
} from '../gen/generate-translation-hashes.ts';

// Throws so the finally block below still removes the mkdtemp root; the catch exits 1.
const fail = (m: string): never => {
  throw new Error(m);
};
// Every assertion's condition runs through probe, so the OK line can state how many held.
let checks = 0;
const probe = (bad: unknown): boolean => {
  checks += 1;
  return Boolean(bad);
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hashes-control-'));
const put = (rel: string, text: string) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
put('www/en.json', '{"a":"one","b":"two"}\n');
put('emails/en/emails.json', '{"x":"ex"}\n');
put('web/en/common.json', '{"w":"web"}\n');

const configs: LocaleConfig[] = [
  { name: 'www', dir: path.join(root, 'www'), multipleNamespaces: false, flatFiles: true },
  { name: 'account-emails', dir: path.join(root, 'emails'), multipleNamespaces: false },
  { name: 'account-web', dir: path.join(root, 'web'), multipleNamespaces: true },
];
const manifestPath = (c: LocaleConfig) => path.join(c.dir, '.translation-hashes.json');

let counter = 0;
// Every call answers a NEW commit, like a git log whose latest commit moved.
const nextCommit = () => `commit-${++counter}`;

function run(write: typeof writeHashManifest): void {
  for (const c of configs) {
    const hashes = processLocaleDir(c);
    if (!hashes) fail(`no hashes for ${c.name}`);
    else write(c.dir, hashes, c.name, c, nextCommit);
  }
}
const snapshot = () => configs.map((c) => fs.readFileSync(manifestPath(c), 'utf-8'));
const same = (a: string[], b: string[]) => a.every((t, i) => t === b[i]);

const quiet = console.log;
console.log = () => undefined;
try {
  run(writeHashManifest);
  const first = snapshot();
  if (probe(!first[0].includes('commit-1'))) fail('first run did not stamp a sourceCommit');

  run(writeHashManifest);
  if (probe(!same(first, snapshot()))) fail('second run with no source change altered a manifest');

  put('www/en.json', '{"a":"one","b":"changed"}\n');
  run(writeHashManifest);
  const third = snapshot();
  if (probe(first[0] === third[0])) fail('changed www string did not update the www manifest');
  if (probe(!third[0].includes('commit-'))) fail('www manifest lost its sourceCommit');
  if (probe(first[1] !== third[1]))
    fail('changing a www string altered the account-emails manifest');

  // Control: the pre-fix writer (always restamp) must trip the idempotence assertion.
  const preFix: typeof writeHashManifest = (dir, hashes, _n, _c, resolve) => {
    const p = path.join(dir, '.translation-hashes.json');
    // tree-write: safe p is under a dir the control's own mkdtemp (os.tmpdir()) root handed in, never the tree
    fs.writeFileSync(p, JSON.stringify({ $meta: { sourceCommit: resolve?.(dir) }, hashes }));
    return p;
  };
  run(preFix);
  const before = snapshot();
  run(preFix);
  if (probe(same(before, snapshot())))
    fail('control did not detect restamping: the test cannot fail');

  // --surface account-emails: only the account-emails manifest changes; account-web and www stay untouched.
  put('www/en.json', '{"a":"one","b":"again"}\n');
  put('emails/en/emails.json', '{"x":"changed"}\n');
  put('web/en/common.json', '{"w":"changed"}\n');
  const names = configs.map((c) => c.name);
  const baseline = snapshot();
  generate(configs, parseSurfaces(['--surface', 'account-emails'], names), nextCommit);
  const after = snapshot();
  if (probe(after[1] === baseline[1]))
    fail('--surface account-emails did not rewrite the account-emails manifest');
  if (probe(after[0] !== baseline[0])) fail('--surface account-emails rewrote the www manifest');
  if (probe(after[2] !== baseline[2]))
    fail('--surface account-emails rewrote the account-web manifest');
  // A requested surface whose English source is missing is an error, not a silent pass.
  {
    let message: string | null = null;
    try {
      generate(
        [{ ...configs[0], dir: path.join(root, 'absent-surface') }],
        [configs[0].name],
        nextCommit
      );
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    // One control, two ways to fail it: no throw at all, or a throw for another reason.
    if (probe(message === null || !message.includes('wrote no manifest'))) {
      fail(
        message === null
          ? '--surface with no English source exited clean'
          : `--surface with no English source threw an unrelated error: ${message}`
      );
    }
  }
  // No surface: every stale manifest is rewritten.
  generate(configs, parseSurfaces([], names), nextCommit);
  const all = snapshot();
  if (probe(all[0] === after[0] || all[2] === after[2])) {
    fail('the no-argument form did not rewrite every changed surface');
  }
  // Success forms: the `=` spelling and a repeated flag both pick exactly the named surfaces.
  const eq = parseSurfaces(['--surface=account-emails'], names);
  if (probe(eq?.join(',') !== 'account-emails'))
    fail(`--surface=account-emails parsed as ${JSON.stringify(eq)}`);
  const twice = parseSurfaces(['--surface', 'account-emails', '--surface=www'], names);
  if (probe(twice?.join(',') !== 'account-emails,www'))
    fail(`repeated --surface parsed as ${JSON.stringify(twice)}`);
  if (probe(parseSurfaces([], names) !== null)) fail('no --surface did not select every surface');
  // Unknown surface and malformed flags are hard errors.
  for (const bad of [['--surface', 'nope'], ['--surface'], ['--bogus']]) {
    let threw = false;
    try {
      parseSurfaces(bad, names);
    } catch {
      threw = true;
    }
    if (probe(!threw)) fail(`parseSurfaces accepted ${bad.join(' ')}`);
  }
} catch (e) {
  console.log = quiet;
  console.error(`FAIL: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  console.log = quiet;
  fs.rmSync(root, { recursive: true, force: true });
}
if (!process.exitCode)
  console.log(
    `OK: ${checks} controls; unchanged manifests stay byte-identical; control detects the pre-fix restamp`
  );
