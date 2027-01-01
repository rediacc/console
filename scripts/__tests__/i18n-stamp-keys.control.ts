/**
 * Control for scripts/gen/i18n-stamp-keys.ts (`npx tsx scripts/gen/i18n-stamp-keys.ts`).
 *
 * Pinned: (1) stamping a prefix touches only keys under it, appends after the existing
 * entries, and leaves every existing entry (a stale one under the prefix included)
 * byte-identical; (2) the
 * fingerprint written is the one check-i18n-naturalization.ts compares (flattenAndHash);
 * (3) an empty prefix is refused; (4) a dry run writes nothing; (5) a missing locale value
 * and a disallowed English-identical value are refused, an `.id` anchor is not; (6) the
 * control: the planner scope assertion rejects the pre-dot matcher `k.startsWith(p)`;
 * (7) a {{placeholder}} set that differs from English is refused; (8) own-property
 * lookups: a key named `constructor` is stamped, not mistaken for stamped; (9) --restamp
 * rewrites a stale entry only where the locale value differs from HEAD, lists an unchanged
 * one, and applies the normal refusals.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NON_ENGLISH_LOCALES } from '@rediacc/locales';
import {
  gitHeadValues,
  identicalAllowed,
  type Ledger,
  planStamps,
  run,
  serializeLedger,
} from '../gen/i18n-stamp-keys.ts';
import { flattenAndHash } from '../lib/crc32.ts';

// Throws so the finally block below still removes the mkdtemp fixture; the catch exits 1.
const fail = (m: string): never => {
  throw new Error(m);
};
// Every assertion's condition runs through probe, so the OK line can state how many held.
let checks = 0;
const probe = (bad: unknown): boolean => {
  checks += 1;
  return Boolean(bad);
};

const en = {
  legal: { consent: { a: 'Agree to the {{doc}}', b: 'Decline' } },
  legalNotes: { c: 'Sibling outside the prefix' },
  pages: { tos: { sections: { s1: { id: 'scope', title: '1. Definitions' } } } },
  old: { d: 'Changed English' },
  ph: { a: 'Hello {{name}}' },
  constructor: 'Own property',
};
const tr = {
  legal: { consent: { a: 'Übersetzt {{doc}}', b: 'Ablehnen' } },
  legalNotes: { c: 'Geschwister' },
  pages: { tos: { sections: { s1: { id: 'scope', title: '1. Definitions' } } } },
  old: { d: 'Alt' },
  ph: { a: 'Hallo {{who}}' },
  constructor: 'Eigenschaft',
};

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stamp-keys-control-'));
const put = (name: string, v: unknown) =>
  fs.writeFileSync(path.join(root, name), `${JSON.stringify(v, null, 2)}\n`);
put('en.json', en);
for (const l of NON_ENGLISH_LOCALES) {
  put(`${l}.json`, l === 'it' ? { ...tr, legal: { consent: { a: 'Accetta {{doc}}' } } } : tr);
}
const seed: Ledger = {
  $meta: { algorithm: 'crc32', note: 'é kept unescaped' },
  languages: Object.fromEntries(
    NON_ENGLISH_LOCALES.map((l) => [l, { 'old.d': 'deadbeef', 'legal.consent.a': '0badc0de' }])
  ),
};
const ledgerPath = path.join(root, '.naturalized-hashes.json');
fs.writeFileSync(ledgerPath, serializeLedger(seed));
const readLedger = () => fs.readFileSync(ledgerPath, 'utf8');
const hashes = flattenAndHash(en, '');

const quiet = { out: process.stdout.write, err: process.stderr.write };
const mute = () => {
  process.stdout.write = (() => true) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
};
const unmute = () => {
  process.stdout.write = quiet.out;
  process.stderr.write = quiet.err;
};

try {
  mute();
  const before = readLedger();
  const dry = run(['--prefix', 'legal.consent', '--lang', 'de'], root);
  const afterDry = readLedger();
  const emptyRc = run(['--prefix', ''], root);
  const noneRc = run([], root);
  const writeRc = run(
    ['--prefix', 'legal.consent', '--lang', 'de', '--lang', 'it', '--write'],
    root
  );
  const tosRc = run(['--prefix', 'pages.tos', '--lang', 'de', '--write'], root);
  const phRc = run(['--prefix', 'ph', '--lang', 'de', '--write'], root);
  const ctorRc = run(['--prefix', 'constructor', '--lang', 'de', '--write'], root);
  unmute();

  // (4) dry run writes nothing; (3) empty / absent prefix refused before any read
  if (probe(dry !== 0)) fail(`dry run rc ${dry}, want 0`);
  if (probe(afterDry !== before)) fail('a dry run wrote the ledger');
  if (probe(emptyRc !== 2 || noneRc !== 2)) fail(`empty prefix rc ${emptyRc}/${noneRc}, want 2`);

  const after = JSON.parse(readLedger()) as Ledger;
  const de = after.languages?.de ?? {};
  // (1) scope, order, existing entries untouched
  const deKeys = Object.keys(de);
  const want = [
    'old.d',
    'legal.consent.a',
    'legal.consent.b',
    'pages.tos.sections.s1.id',
    'constructor',
  ];
  if (probe(JSON.stringify(deKeys) !== JSON.stringify(want))) {
    fail(`de keys ${JSON.stringify(deKeys)}, want ${JSON.stringify(want)}`);
  }
  if (probe(de['old.d'] !== 'deadbeef')) fail('an existing entry outside the prefix was rewritten');
  if (probe(de['legal.consent.a'] !== '0badc0de'))
    fail('a stale entry under the prefix was restamped');
  if (probe('legalNotes.c' in de)) fail('a sibling key sharing the prefix text was stamped');
  if (probe(Object.keys(after.languages?.fr ?? {}).length !== 2))
    fail('an unnamed locale was stamped');
  // (2) the gate's own fingerprint
  if (probe(de['legal.consent.b'] !== hashes['legal.consent.b']))
    fail('fingerprint differs from gate');
  // (5) refusals: it lacks legal.consent.b; de's "1. Definitions" is English-identical
  if (probe(writeRc !== 1)) fail(`missing locale value rc ${writeRc}, want 1`);
  if (probe('legal.consent.b' in (after.languages?.it ?? {})))
    fail('a missing locale value was stamped');
  if (probe(tosRc !== 1)) fail(`identical title rc ${tosRc}, want 1`);
  if (probe('pages.tos.sections.s1.title' in de)) fail('an English-identical title was stamped');
  // (7) placeholder mismatch refused; (8) `constructor` is a real key, stamped
  if (probe(phRc !== 1)) fail(`placeholder mismatch rc ${phRc}, want 1`);
  if (probe('ph.a' in de)) fail('a value with a different placeholder set was stamped');
  if (probe(ctorRc !== 0 || !Object.hasOwn(de, 'constructor')))
    fail('a key named constructor was not stamped');
  if (probe(!readLedger().includes('é kept unescaped'))) fail('non-ASCII was escaped on write');
  if (probe(before === readLedger())) fail('a --write run changed nothing');

  // (10) identical-to-English: a translatable key is refused, a `.methodologyHref` path is
  // allowed; the first assertion fails if the refusal were removed.
  const idPlan = planStamps({
    enValues: { 'p.value': 'Hello', 'p.methodologyHref': '/blog/x' },
    enHashes: { 'p.value': '1', 'p.methodologyHref': '2' },
    localeValues: { de: { 'p.value': 'Hello', 'p.methodologyHref': '/blog/x' } },
    ledger: { languages: {} },
    prefixes: ['p'],
    langs: ['de'],
  }).de;
  if (probe(idPlan.refused.map((r) => r.key).join() !== 'p.value'))
    fail(`identical refusal ${JSON.stringify(idPlan.refused)}`);
  if (probe(idPlan.stamp.map(([k]) => k).join() !== 'p.methodologyHref'))
    fail('an identical methodologyHref was not stamped');
  // f0fa40f0.1: an English sentence under a methodologyHref key is prose and is refused.
  const proseHref = planStamps({
    enValues: { 'p.methodologyHref': 'Read our methodology page' },
    enHashes: { 'p.methodologyHref': '3' },
    localeValues: { de: { 'p.methodologyHref': 'Read our methodology page' } },
    ledger: { languages: {} },
    prefixes: ['p'],
    langs: ['de'],
  }).de;
  if (probe(proseHref.refused.map((r) => r.key).join() !== 'p.methodologyHref'))
    fail('an English sentence under methodologyHref was stamped');
  // 7626d411.2: a capitalised English word after a slash is prose, not a path; a real slug still passes.
  const wordHref = planStamps({
    enValues: { 'p.methodologyHref': '/Methodology', 'p.other.methodologyHref': '/blog/x-y' },
    enHashes: { 'p.methodologyHref': '4', 'p.other.methodologyHref': '5' },
    localeValues: {
      de: { 'p.methodologyHref': '/Methodology', 'p.other.methodologyHref': '/blog/x-y' },
    },
    ledger: { languages: {} },
    prefixes: ['p'],
    langs: ['de'],
  }).de;
  if (probe(wordHref.refused.map((r) => r.key).join() !== 'p.methodologyHref'))
    fail('a slash-prefixed English word under methodologyHref was stamped');
  if (probe(wordHref.stamp.map(([k]) => k).join() !== 'p.other.methodologyHref'))
    fail('a lowercase slug path under methodologyHref was refused');

  // A word that is the same in one language is stamped there and refused in every other language.
  const sameWord = (key: string, lang: string) =>
    planStamps({
      enValues: { [key]: 'Note' },
      enHashes: { [key]: '6' },
      localeValues: { [lang]: { [key]: 'Note' } },
      ledger: { languages: {} },
      prefixes: ['cliReference'],
      langs: [lang],
    })[lang];
  if (probe(sameWord('cliReference.admonitions.note', 'fr').stamp.length !== 1))
    fail('the French word that equals English was refused');
  if (probe(sameWord('cliReference.admonitions.note', 'de').refused.length !== 1))
    fail('an untranslated German word was stamped');
  // What the check of completeness accepts (a name, a source) and what the word list of a language names is right as well.
  if (probe(!identicalAllowed('market.items.pro', 'Business', 'de')))
    fail('a name that every language keeps was refused');
  if (
    probe(
      !identicalAllowed('p.value', 'Bonus', 'pl') === !identicalAllowed('p.value', 'Bonus', 'da')
    )
  )
    fail('the word list of one language decided for another');

  // A typed `rdc` command under a `.command` key stays byte-identical; a sentence there, or one about rdc elsewhere, is prose.
  const cmdValues = {
    'p.command': 'rdc repo list',
    'p.x.command': 'Run rdc now',
    'p.note': 'rdc is free',
  };
  const cmd = planStamps({
    enValues: cmdValues,
    enHashes: { 'p.command': '6', 'p.x.command': '7', 'p.note': '8' },
    localeValues: { de: cmdValues },
    ledger: { languages: {} },
    prefixes: ['p'],
    langs: ['de'],
  }).de;
  if (probe(cmd.stamp.map(([k]) => k).join() !== 'p.command'))
    fail(`an rdc command: stamped ${JSON.stringify(cmd.stamp)}`);
  if (probe(cmd.refused.map((r) => r.key).join() !== 'p.x.command,p.note'))
    fail(`prose about rdc: refused ${JSON.stringify(cmd.refused)}`);

  // 5ca99975.2: a sentence that opens with a real command is prose too; only a value that parses as a command line is one.
  const parsed: Record<string, boolean> = {
    'rdc repo fork gitlab --tag upgrade --up': true,
    'rdc backup restore shop@fra-1 -m par-1 --as shop --at <snapshot-id> --up': true,
    'rdc server install server-1 --domain accounts.example.com --bundle ./bundle': true,
    'rdc term connect app:debug -c "docker ps"': true,
    'rdc repo fork shop --tag fix --up -o json': true,
    'rdc repo list is how you start': false,
    'rdc repo list --help shows the repositories': false,
    'rdc repo fork gitlab, then delete it.': false,
    'rdc repo list.': false,
    'rdc is the command line tool': false,
    'rdc repo list --no-such-flag': false,
    // 42c320e3.1: words after `--` are arguments of the command, not the end of the check.
    'rdc repo list -- is how you start': false,
    'rdc repo exec shop -c web -- ls -la /var/log': true,
    // 42c320e3.2: punctuation after a quoted word, or alone, closes a sentence.
    'rdc term connect app:debug -c "docker ps".': false,
    "rdc term connect -c 'docker ps'.": false,
    'rdc term connect -c "docker ps" !': false,
  };
  for (const [value, want] of Object.entries(parsed)) {
    if (probe(identicalAllowed('p.command', value, 'de') !== want))
      fail(`command line ${JSON.stringify(value)}: allowed=${!want}, want ${want}`);
  }

  // (6) control: the scope assertion must reject the pre-dot matcher `k.startsWith(p)`,
  // which treats `legalNotes.c` as under `legal`. Real planner first, then the mutant.
  const enHashes = { 'legal.consent.a': '1', 'legalNotes.c': '2' };
  const scopedTo = (keys: string[], p: string) =>
    keys.every((k) => k === p || k.startsWith(`${p}.`));
  const plans = planStamps({
    enValues: { 'legal.consent.a': 'x', 'legalNotes.c': 'y' },
    enHashes,
    localeValues: { de: { 'legal.consent.a': 'x2', 'legalNotes.c': 'y2' } },
    ledger: { languages: {} },
    prefixes: ['legal'],
    langs: ['de'],
  });
  const real = plans.de.stamp.map(([k]) => k);
  if (probe(JSON.stringify(real) !== '["legal.consent.a"]' || !scopedTo(real, 'legal'))) {
    fail(`planner scope ${JSON.stringify(real)}`);
  }
  const mutant = Object.keys(enHashes).filter((k) => k.startsWith('legal'));
  if (probe(scopedTo(mutant, 'legal')))
    fail('control: the scope assertion passes an unscoped stamp');

  // (9) --restamp: re-translated stale key restamped in place, unchanged stale key listed only, placeholder mismatch refused; HEAD is injected because the fixture is no repository.
  const enR = { r: { a: 'New A', b: 'New B', c: 'Hello {{x}}' } };
  const deR = { r: { a: 'Neu A', b: 'Neu B', c: 'Hallo {{y}}' } };
  const headDe: Record<string, string> = {
    'r.a': 'Alt A',
    'r.b': 'Neu B',
    'r.c': 'Hallo {{x}}',
  };
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'stamp-keys-restamp-'));
  try {
    const put2 = (name: string, v: unknown) =>
      fs.writeFileSync(path.join(root2, name), `${JSON.stringify(v, null, 2)}\n`);
    put2('en.json', enR);
    put2('de.json', deR);
    const stale = { 'r.a': 'deadbeef', 'r.b': 'deadbeef', 'r.c': 'deadbeef' };
    const ledger2 = path.join(root2, '.naturalized-hashes.json');
    fs.writeFileSync(ledger2, serializeLedger({ languages: { de: { ...stale } } }));
    const head = () => headDe;
    const hR = flattenAndHash(enR, '');
    const read2 = () =>
      (JSON.parse(fs.readFileSync(ledger2, 'utf8')) as Ledger).languages?.de ?? {};
    mute();
    const plainRc = run(['--prefix', 'r', '--lang', 'de', '--write'], root2, head);
    const afterPlain = read2();
    const reRc = run(['--prefix', 'r', '--lang', 'de', '--restamp', '--write'], root2, head);
    const afterRe = read2();
    const stillStale = fs.readFileSync(ledger2, 'utf8');
    const confirm = ['--lang', 'de', '--restamp', '--confirm', '--write'];
    run(['--prefix', 'r', ...confirm], root2, head);
    const afterGroup = read2()['r.b'];
    run(['--prefix', 'r.b', ...confirm], root2, head);
    const afterConfirm = read2()['r.b'];
    fs.writeFileSync(ledger2, stillStale);
    unmute();
    if (probe(afterGroup !== 'deadbeef')) fail('--confirm took a whole group');
    if (probe(afterConfirm !== hR['r.b'])) fail('a confirmed translation was not restamped');
    if (probe(plainRc !== 0 || JSON.stringify(afterPlain) !== JSON.stringify(stale))) {
      fail('without --restamp a stale entry was rewritten');
    }
    if (probe(afterRe['r.a'] !== hR['r.a'])) fail('a re-translated stale key was not restamped');
    if (probe(afterRe['r.b'] !== 'deadbeef')) fail('an unchanged stale key was restamped');
    if (probe(afterRe['r.c'] !== 'deadbeef' || reRc !== 1)) {
      fail(`a placeholder mismatch was not refused under --restamp (rc ${reRc})`);
    }
    if (probe(JSON.stringify(Object.keys(afterRe)) !== '["r.a","r.b","r.c"]'))
      fail('restamp reordered');
    const listed = planStamps({
      enValues: { 'r.b': 'New B' },
      enHashes: { 'r.b': hR['r.b'] },
      localeValues: { de: { 'r.b': 'Neu B' } },
      ledger: { languages: { de: { 'r.b': 'deadbeef' } } },
      prefixes: ['r'],
      langs: ['de'],
      headValues: { de: { 'r.b': 'Neu B' } },
    }).de;
    if (probe(listed.unchanged.join() !== 'r.b' || listed.restamp.length))
      fail('unchanged key not listed');

    // (10) --since: a value committed after <rev> is restamped against <rev> and stays "unchanged" against HEAD; r.b is still stale from above.
    const revReader = (_d: string, _l: string, rev: string) =>
      rev === 'OLD' ? { ...headDe, 'r.b': 'Alt B' } : headDe;
    mute();
    const headRc = run(
      ['--prefix', 'r.b', '--lang', 'de', '--restamp', '--write'],
      root2,
      revReader
    );
    const afterHead = read2();
    const sinceRc = run(
      ['--prefix', 'r.b', '--lang', 'de', '--restamp', '--since', 'OLD', '--write'],
      root2,
      revReader
    );
    const afterSince = read2();
    const badRc = run(['--prefix', 'r', '--since', 'OLD'], root2, revReader);
    unmute();
    if (probe(headRc !== 0 || afterHead['r.b'] !== 'deadbeef')) {
      fail('without --since a value committed after the base was restamped');
    }
    if (probe(sinceRc !== 0 || afterSince['r.b'] !== hR['r.b'])) {
      fail('--since did not restamp a value changed after <rev>');
    }
    if (probe(badRc !== 2)) fail(`--since without --restamp was not rejected (rc ${badRc})`);
    mute();
    const badHeadRc = run(['--prefix', 'r', '--since', 'HEAD'], root2, revReader);
    // Without --since r.b is listed as unchanged on stdout; capture it through a dry run.
    fs.writeFileSync(ledger2, serializeLedger({ languages: { de: { ...stale } } }));
    const captured: string[] = [];
    const realWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((c: string | Uint8Array) => {
      captured.push(String(c));
      return true;
    }) as typeof process.stdout.write;
    run(['--prefix', 'r.b', '--lang', 'de', '--restamp'], root2, revReader);
    process.stdout.write = realWrite;
    unmute();
    if (probe(badHeadRc !== 2))
      fail(`--since HEAD without --restamp was not rejected (rc ${badHeadRc})`);
    if (probe(!captured.join('').includes('= r.b: stale, locale value unchanged since HEAD'))) {
      fail('an unchanged stale key was not listed as unchanged without --since');
    }

    // (11) the real reader: a file present at HEAD, a file absent from HEAD, a bad rev, a corrupt file.
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'stamp-keys-gitreader-'));
    try {
      const sh = (...a: string[]) =>
        execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
          cwd: repo,
          stdio: 'ignore',
        });
      sh('init', '-q');
      fs.writeFileSync(path.join(repo, 'de.json'), '{"r":{"a":"Eins"}}\n');
      fs.writeFileSync(path.join(repo, 'fr.json'), '{not json\n');
      sh('add', '--', 'de.json', 'fr.json');
      sh('commit', '-q', '-m', 'seed');
      if (probe(JSON.stringify(gitHeadValues(repo, 'de')) !== '{"r.a":"Eins"}')) {
        fail('the real reader did not return the committed values');
      }
      if (probe(Object.keys(gitHeadValues(repo, 'it')).length !== 0)) {
        fail('a locale file absent from HEAD was not read as {}');
      }
      let badRev = '';
      try {
        gitHeadValues(repo, 'de', 'NOSUCHREV');
      } catch (e) {
        badRev = (e as Error).message;
      }
      if (probe(!badRev.includes('cannot resolve revision NOSUCHREV')))
        fail('a bad rev was not named');
      let corrupt = '';
      try {
        gitHeadValues(repo, 'fr');
      } catch (e) {
        corrupt = (e as Error).message;
      }
      if (probe(!corrupt.includes('not readable JSON')))
        fail(`a corrupt file lost its cause: ${corrupt}`);
      // CONTROL: a blob the tree names but the object store lost is an error, not {}.
      const blob = execFileSync('git', ['rev-parse', 'HEAD:de.json'], {
        cwd: repo,
        encoding: 'utf8',
      }).trim();
      const objPath = path.join(repo, '.git', 'objects', blob.slice(0, 2), blob.slice(2));
      fs.chmodSync(objPath, 0o644);
      fs.rmSync(objPath);
      let lost = '';
      try {
        gitHeadValues(repo, 'de');
      } catch (e) {
        lost = (e as Error).message;
      }
      if (probe(!lost.includes('git show')))
        fail(`a lost blob was read as absent: ${JSON.stringify(lost)}`);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(root2, { recursive: true, force: true });
  }
} catch (e) {
  unmute();
  console.error(`FAIL: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  unmute();
  fs.rmSync(root, { recursive: true, force: true });
}
if (!process.exitCode)
  console.log(
    `OK: ${checks} controls; prefix-scoped append-only stamps with the gate fingerprint; refusals hold`
  );
