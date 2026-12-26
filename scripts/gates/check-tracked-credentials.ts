#!/usr/bin/env tsx
/**
 * Gate: no credential material may sit in a TRACKED file.
 *
 * WHY THIS EXISTS. On 2026-09-05 the operator asked whether AWS access key IDs were
 * sitting in the clear in agent/plans/PLAN-secret-namespace-migration.md. Four of them were,
 * plus a Cloudflare token id, committed 2026-09-03 into a PUBLIC repo. The secret halves
 * were never there and an access key id cannot authenticate alone -- but it names the
 * account, pairs with any leaked secret half, and is what GitHub's own scanning alerts
 * on. ses-eu and ses-us were rotated, because redacting a value whose history is already
 * on a public remote does not unpublish it.
 *
 * WHY NOTHING CAUGHT IT. Six secret-related gates existed. Exactly one knew the AKIA
 * shape -- scripts/gates/check-env-credential-drift.ts -- and only as TEST FIXTURES; it
 * compares .env against the rotation manifest. Nothing scanned tracked TEXT at all. A
 * design document was never in any gate's scope.
 *
 * SCOPE: `git ls-files`, which is what a runner checks out and what a public remote
 * serves. Untracked working files are out of scope; they are not published. The scan
 * reads the WORKING TREE copy of each tracked path deliberately, so a leak is caught
 * before the commit that publishes it, not after.
 *
 * A PEM HEADER IS A SHAPE; THE BASE64 BODY IS THE SECRET. The first real run of this
 * gate flagged 41 files on `-----BEGIN ... PRIVATE KEY-----` alone. Every one was a
 * header with NO key material: `"-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END..."`
 * in docs, in doc-comments, in config fixtures. Matching the header alone makes this
 * gate fire on every document that explains what a private key looks like, and a gate
 * that reds on documentation gets switched off. So a hit requires an actual base64 body
 * (see `hasPemBody`), which takes 41 findings to 2.
 *
 * ...AND THOSE 2 ARE WHY THERE IS A BASELINE. They are legitimate, permanent test
 * fixtures: `validateSSHPrivateKey` cannot be tested without a validly-shaped key. No
 * rule separates a well-made fixture from a real key BY SHAPE -- that is a property of
 * the problem, not a gap in the regex -- so the known ones are frozen by id and anything
 * NEW is an addition. Shrink-only, enforced on the WRITE path through
 * scripts/lib/shrink-only-baseline.ts, the shared guard the other frozen-backlog gates
 * use: a reseed that drains two findings and absorbs one satisfies "the total did not
 * grow" while violating "the set only loses members".
 *
 * The AWS half contributes one baseline entry: AWS's documented example key in the ai-lab secret-hiding probe, pinned to its value. The selftest assembles its synthetic ids at run time and never writes them to a tracked file, so any other AKIA/ASIA/AIDA/AROA id is an addition and reds on sight -- which is the
 * class the operator actually asked about. An AWS finding is therefore keyed on the VALUE,
 * not the file: `<path>:AWS_KEY_ID:sha256=<12 hex>`, one id per distinct key id. The one
 * operator-ruled exception (a deactivated key id in an append-only store) is pinned to
 * that single value, so a second, different id appended to the same file still reds. A
 * file-wide `<path>:AWS_KEY_ID` entry exempted every id the file would ever hold.
 *
 * TOKEN SHAPES ARE GATED TOO, and the reason they were nearly left out is worth keeping.
 * `ghp_` and `xox*` both matched on the first run and both hits were synthetic --
 * .claude/hooks/stop/worklist-cases/26-migrate.sh plants `ghp_` + the literal alphabet to
 * prove the worklist store redacts tokens. I first excluded them on the grounds that
 * telling a fixture from a leak would need a baseline; by the time the PEM half was
 * finished this gate HAD a baseline, so that reason had quietly stopped being true and
 * the only thing it still bought was a hole. Operator ruling 2026-09-05: close it. A
 * committed PAT or Slack token now reds on sight, and the one fixture is frozen by id.
 *
 * ---- gate ----
 * step: Tracked credentials
 * needs: node
 * lane: quality-code
 * ---- end gate ----
 */
/*
 * THE BASELINE MUST STAY TRACKED. CI checks out only tracked files, so an untracked
 * .ci/config/tracked-credentials-baseline.json would leave this gate reading an EMPTY
 * frozen set in CI and reporting both known fixtures as brand-new findings -- red on
 * main, for nothing. It is not declared as a manifest `leaf`, because that field mirrors
 * what package.json resolves to and check:ci-gen-gates enforces the mirror.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ControlCase, summarizeControls } from '../lib/controls.js';
import { envRoot } from '../lib/repo-root.js';
import {
  baselineAdditions,
  commitBaseline,
  selftestVerdict,
  sharedSelftestCases,
} from '../lib/shrink-only-baseline.js';

// ANCHORED ON THIS FILE, not on the caller's working directory. This read `process.env.TRACKED_CRED_ROOT ?? process.cwd()`, which check:ci-gate-cwd-independence did not see: its pattern only matched cwd as the FIRST argument of path.resolve/join, so the commonest shape of its own rule passed. The seam is preserved -- TRACKED_CRED_ROOT still overrides -- but the default is derived
// from this file's location.
const ROOT = envRoot('TRACKED_CRED_ROOT');
const BASELINE = join(ROOT, '.ci', 'config', 'tracked-credentials-baseline.json');
const KEY = 'credentialShapedFindings';

/**
 * AWS access key id: the leak class this gate was written for.
 *
 * THESE TWO MUST STAY VALID IN BOTH ENGINES. Their `.source` is handed to `git grep -E`
 * as the prefilter AND used as a JS RegExp for the precise pass, so one spelling serves
 * both and cannot drift. POSIX ERE has no `(?:` -- writing the alternation as a
 * non-capturing group made git grep exit 128, which the `candidates` guard reported as a
 * failed scan rather than a clean repo. A plain group is legal in both. The
 * `prefilter accepts the patterns` control below runs the real `git grep` so a future
 * PCRE-ism is caught by the selftest instead of on the first real run.
 */
const AWS_RE = /\b(AKIA|ASIA|AIDA|AROA)[0-9A-Z]{16}\b/;
/** Hex digits of sha256(id) an AWS finding carries: enough to tell two ids apart, never the id itself. */
const AWS_DIGEST_HEX = 12;
const PEM_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
/**
 * Token shapes, kept in step with .claude/hooks/stop/wl_store.py::_SECRET_SHAPES.
 *
 * THAT LIST IS THE REPO'S OWN, and its comment says the shapes "must never reach a
 * TRACKED file" -- which is this gate's entire job. On 2026-09-06 a sweep found the
 * gate covered only 4 of its 7: `github_pat_` (fine-grained PATs), `whsec_` (Stripe
 * webhook secrets, and this repo runs Stripe in three regions) and `sk-` were
 * missing here while the worklist store had been redacting them at its own door for
 * months. A detector narrower than the redactor guarding the same files is a gap
 * with a paper trail.
 *
 * Keep the two in step. If a shape is added there, add it here.
 */
const TOKEN_RE =
  /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bwhsec_[A-Za-z0-9]{24,}|\bsk-[A-Za-z0-9]{32,}|\bsk_(live|test)_[A-Za-z0-9]{20,}/;
/** Key material: a base64 run long enough that no prose or elision reaches it. */
const B64_RUN = /^[A-Za-z0-9+/=]{40,}/;

/**
 * ANTI-VACUITY FLOOR. This gate scans a file list; a list that came back empty -- a bad
 * TRACKED_CRED_ROOT, a run outside a work tree, a `git` that failed -- would print the
 * same tick as a clean repo. 4,723 tracked paths exist today, so a floor far below that
 * catches a broken scan without firing on ordinary churn. A check that cannot tell
 * "clean" from "did not run" is not evidence.
 */
const MIN_FILES = 500;

/**
 * True when a PEM header is followed by ACTUAL key material, in either shape this repo
 * writes: a real block whose body is on the next line, or a JSON/TS string literal where
 * the body follows an escaped `\n` on the SAME line. Up to 3 lines of lookahead absorbs
 * the RFC1421 `Proc-Type:`/`DEK-Info:` headers an encrypted key carries.
 */
export function hasPemBody(text: string): boolean {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const m = PEM_BEGIN.exec(lines[i]);
    if (!m) continue;
    const sameLine = lines[i]
      .slice(m.index + m[0].length)
      .replace(/\\+n/g, '')
      .replace(/^["'\s]+/, '');
    if (B64_RUN.test(sameLine)) return true;
    // The budget counts SKIPPED header lines, not lines looked at: decrementing on the
    // body line too made an encrypted key (Proc-Type, DEK-Info, blank, body) run out of
    // lookahead exactly one line before its own body.
    for (let j = i + 1, skips = 3; j < lines.length; j += 1) {
      const l = lines[j].replace(/^["'\s]+/, '');
      if (B64_RUN.test(l)) return true;
      if (!/^(?:Proc-Type|DEK-Info|\r?$)/.test(l)) break;
      if ((skips -= 1) < 0) break;
    }
  }
  return false;
}

/**
 * Submodules whose own tracked files are scanned beside the root's: `git ls-files` and `git grep` at the root stop at a gitlink, so a submodule's files are invisible to them. A submodule that is not checked out contributes nothing, and its fixtures then read as gone, so the gate runs in quality-code, which holds it.
 */
const SCANNED_SUBMODULES = ['private/ai-lab'];

function trackedFiles(root: string): string[] {
  const lsFiles = (dir: string): string[] => {
    const out = execFileSync('git', ['-C', dir, 'ls-files', '-z'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 256 * 1024 * 1024,
    });
    return out.split('\0').filter(Boolean);
  };
  try {
    const files = lsFiles(root);
    for (const sub of SCANNED_SUBMODULES) {
      if (!existsSync(join(root, sub, '.git'))) continue;
      for (const f of lsFiles(join(root, sub))) files.push(`${sub}/${f}`);
    }
    return files;
  } catch {
    return []; // the floor below turns this into a loud VACUOUS, never a quiet tick
  }
}

/**
 * `git grep` narrows 4,723 paths to a handful in ~0.15s; the precise check then reads
 * only those. Scanning every tracked file in-process would be correct too, and far
 * slower, for the same answer.
 */
function candidates(root: string): string[] {
  const found = candidatesIn(root);
  for (const sub of SCANNED_SUBMODULES) {
    if (!existsSync(join(root, sub, '.git'))) continue;
    for (const f of candidatesIn(join(root, sub))) found.push(`${sub}/${f}`);
  }
  return found;
}

function candidatesIn(dir: string): string[] {
  try {
    const out = execFileSync(
      'git',
      [
        '-C',
        dir,
        'grep',
        '-lI',
        '-E',
        '-e',
        AWS_RE.source,
        '-e',
        PEM_BEGIN.source,
        '-e',
        TOKEN_RE.source,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }
    );
    return out.split('\n').filter(Boolean);
  } catch (e) {
    // ONLY exit 1 means "no match". Anything else -- a bad pattern, a broken work tree,
    // git missing -- must not be laundered into an empty result set, because an empty
    // result set is indistinguishable from a clean repo and would print the tick.
    const status = (e as { status?: number }).status;
    if (status === 1) return [];
    throw new Error(`git grep failed (exit ${String(status)}); the scan did not run`);
  }
}

/**
 * One finding per DISTINCT AWS access key id in `text`, keyed `<path>:AWS_KEY_ID:sha256=<hex>`. The digest pins a baseline entry to one value, so the entry cannot exempt the next id the same file gains; the id itself is never part of the finding.
 */
export function awsKeyIdFindings(path: string, text: string): string[] {
  const ids = new Set(text.match(new RegExp(AWS_RE.source, 'g')) ?? []);
  return [...ids].map((id) => {
    const digest = createHash('sha256').update(id).digest('hex').slice(0, AWS_DIGEST_HEX);
    return `${path}:AWS_KEY_ID:sha256=${digest}`;
  });
}

/**
 * One finding per DISTINCT token value in `text`, keyed `<path>:TOKEN:sha256=<hex>`, pinned the same way as an AWS id (review finding 57d37c18.1): a file-wide `<path>:TOKEN` entry exempted every token the file would ever gain, so a real token added beside a fixture went unseen.
 */
export function tokenFindings(path: string, text: string): string[] {
  const values = new Set(Array.from(text.matchAll(new RegExp(TOKEN_RE.source, 'g')), (m) => m[0]));
  return [...values].map((v) => {
    const digest = createHash('sha256').update(v).digest('hex').slice(0, AWS_DIGEST_HEX);
    return `${path}:TOKEN:sha256=${digest}`;
  });
}

/** Ids are `<path>:<shape>` (an AWS id or a token adds `:sha256=<hex>`), the form the shared guard expects. */
export function scan(root: string): string[] {
  const ids = new Set<string>();
  for (const f of candidates(root)) {
    let text: string;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const id of awsKeyIdFindings(f, text)) ids.add(id);
    if (hasPemBody(text)) ids.add(`${f}:PEM_BODY`);
    for (const id of tokenFindings(f, text)) ids.add(id);
  }
  return [...ids].sort((a, b) => Number(a > b) - Number(a < b));
}

function readBaseline(): string[] {
  if (!existsSync(BASELINE)) return [];
  return (JSON.parse(readFileSync(BASELINE, 'utf8'))[KEY] ?? []) as string[];
}

/** The length a note line must stay strictly under: R18's floor in .ci/config/prose-style-rules.json, where a line of this length or more is the shape the prose gate may flag. */
export const NOTE_LINE_FLOOR = 768;

/**
 * The baseline's `note`, one whole sentence group per line so no line passes the R18 floor. `--write-baseline` writes exactly this, and the selftest refuses a tracked file whose note differs from it: on 2026-11-24 the file had gained the eu key's record by hand while this text still described one AWS entry, so the next `--write-baseline` would have erased that record.
 */
export const BASELINE_NOTE: readonly string[] = [
  'SHRINK-ONLY. Credential SHAPES in tracked files. Entries here are legitimate, permanent test fixtures -- a validly-shaped key or token that a test cannot do without.',
  'Nothing separates a good fixture from a real credential by shape, so the known ones are frozen and anything new reds.',
  'One AWS entry is a fixture: the documented AWS example key in the ai-lab secret-hiding probe, pinned by sha256 so it cannot exempt another id. Any other new AWS_KEY_ID means a real key id reached a PUBLIC remote, so rotate it and do not baseline it.',
  'Two other AWS entries were baselined once, pinned by sha256, both dead keys, while their ids sat in the deleted agent/worklist/ace763dd.jsonl; they left the baseline with that file.',
  '73cb9b0ee6db was the deactivated rediacc-ses-asia key id (operator ruling ASKED:2026-11-24T17:3xZ). b28ffa442441 was the rediacc-ses-eu key minted 2026-09-02, deactivated 2026-11-10T13:52Z and deleted at AWS 2026-11-10T13:54Z (operator ruling ASKED:2026-11-24T19:47Z). Either id reappearing in a tracked file is a finding again.',
  'A TOKEN entry is only a visibly synthetic fixture, pinned by sha256 to its one value like an AWS id, so it cannot exempt another token in the same file.',
];

/** Why a note fails its shape, or '' when every line is a whole sentence group under the floor. Pure. */
export function noteProblem(note: readonly string[], floor: number = NOTE_LINE_FLOOR): string {
  if (note.length === 0) return 'the note is empty';
  for (const [i, line] of note.entries()) {
    if (line.length >= floor)
      return `line ${i + 1} is ${line.length} characters, at or past ${floor}`;
    if (!line.endsWith('.')) return `line ${i + 1} does not end on a full stop`;
  }
  return '';
}

function selftest(): number {
  const cases: ControlCase[] = [];
  const check = (name: string, ok: boolean, detail?: string) => cases.push({ name, ok, detail });

  for (const c of sharedSelftestCases()) check(`shared: ${c.name}`, c.ok, c.detail);

  // ASSEMBLED FROM PARTS, ON PURPOSE. A literal AKIA + 16 in this file makes the gate a finding in its OWN scan the moment the file is tracked -- which is exactly what happened on the first run after `git add`, and the baseline note forbids the easy way out ("rotate it, do not baseline it") for a reason. It also states this gate's honest limit out loud: it matches LITERALS, so a credential split across a concatenation evades it here and anywhere else. Every scanner of this kind shares that limit; the gate is a floor against carelessness, not against intent.
  const plantedAwsId = 'AKIA' + 'WXE5TUDQ4T2EY5KV';
  check('an AWS access key id is detected', AWS_RE.test(`key ${plantedAwsId} here`));
  // CONTROL: without this the gate would fire on every document discussing AWS, and the next person to trip on it would delete the pattern rather than narrow it.
  check('CONTROL: prose naming AKIA does not match', !AWS_RE.test('we rotate the AKIA keys'));
  // The redacted spelling this repo now uses must stay clean, or the gate reds on its own fix.
  check('CONTROL: the redacted spelling is clean', !AWS_RE.test('ses-eu `AKIA...redacted`'));

  // Assembled from parts for the same reason as the AWS id above: a literal here would make this gate a finding in its own scan.
  const ghp = 'ghp' + '_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
  check('a GitHub token is detected', TOKEN_RE.test(`token ${ghp} here`));
  check('a Slack token is detected', TOKEN_RE.test('xox' + 'b-1234567890-abcdef'));
  // CONTROL: the prefix alone is a word people write in prose and in docs; only the full shape is a credential.
  check('CONTROL: the bare prefix is not a finding', !TOKEN_RE.test('a ghp_ style token'));
  check('CONTROL: a short xox- string is not a finding', !TOKEN_RE.test('xox-abc'));
  // The three the sweep found missing, each assembled from parts so this file is not itself a finding.
  check(
    'a fine-grained GitHub PAT is detected',
    TOKEN_RE.test('github' + '_pat_' + 'A'.repeat(24))
  );
  check('a Stripe webhook secret is detected', TOKEN_RE.test('whsec' + '_' + 'B'.repeat(28)));
  check('a Stripe live key is detected', TOKEN_RE.test('sk' + '_live_' + 'C'.repeat(24)));
  check('an sk- style key is detected', TOKEN_RE.test('sk' + '-' + 'D'.repeat(36)));
  // CONTROL: the elided spelling this repo uses in prose must stay clean, or the gate reds on the very documents that record a past leak safely.
  check(
    'CONTROL: an ELIDED key in prose is not a finding',
    !TOKEN_RE.test('the active key `sk_live_...kVQA`, last used 2026-02-25')
  );
  // CONTROL: a region suffix is not a credential. `ASIA` is in the AWS alternation, and STRIPE_SECRET_KEY_ASIA appears all over this repo.
  check(
    'CONTROL: a region suffix named ASIA is not a finding',
    !AWS_RE.test('STRIPE_SECRET_KEY_ASIA') && !AWS_RE.test('OTLP_CLIENT_CREDENTIALS_ASIA')
  );

  const body = 'MIIEowIBAAKCAQEA7x9kQ2mNvBc3pLzR8dYfWqTgXhJsKmPbNvCxZaEiOuYtRwQl';
  check('a real PEM block is detected', hasPemBody(`-----BEGIN RSA PRIVATE KEY-----\n${body}\n`));
  check(
    'a JSON-escaped PEM string is detected',
    hasPemBody(`{"privateKey":"-----BEGIN OPENSSH PRIVATE KEY-----\\n${body}\\n"}`)
  );
  check(
    'an encrypted PEM is detected past its RFC1421 headers',
    hasPemBody(
      `-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,A1\n\n${body}\n`
    )
  );
  // THE LOAD-BEARING CONTROL. This exact shape appears in 41 tracked files -- docs, doc-comments, config fixtures. If it ever starts matching, this gate reds on documentation and gets switched off within the day.
  check(
    'CONTROL: a PEM header with an ELISION is not a finding',
    !hasPemBody('"-----BEGIN OPENSSH PRIVATE KEY-----\\n...\\n-----END OPENSSH PRIVATE KEY-----"')
  );
  check(
    'CONTROL: "private key" in prose is not a finding',
    !hasPemBody('the private key is in Bitwarden')
  );

  // THE TWO LISTS MUST NOT DRIFT APART AGAIN. This gate covered 4 of the 7 shapes in wl_store.py::_SECRET_SHAPES for months, while that redactor -- whose own comment says the shapes "must never reach a TRACKED file" -- caught all 7 at its door. Aligning them once fixes today; this keeps them aligned, by reading the redactor's list rather than a copy of it.
  //
  // BEHAVIOURAL, not textual. Comparing pattern SOURCES said this gate did not cover `ghp_`, because it spells that alternation `(ghp|gho|ghu|ghs|ghr)_` -- a false alarm about a shape it has always caught. So each shape gets a sample and the question is whether the gate DETECTS it.
  const redactor = join(ROOT, '.claude', 'hooks', 'stop', 'wl_store.py');
  const sampleFor: Record<string, string> = {
    '-----BEGIN': `-----BEGIN RSA PRIVATE KEY-----\n${'M'.repeat(64)}\n`,
    ghp_: `ghp_${'a'.repeat(36)}`,
    github_pat_: `github_pat_${'a'.repeat(24)}`,
    AKIA: `AKIA${'A1B2C3D4E5F6G7H8'}`,
    xox: `xoxb-${'1'.repeat(12)}`,
    whsec_: `whsec_${'a'.repeat(28)}`,
    'sk-': `sk-${'a'.repeat(36)}`,
  };
  const detects = (t: string) => AWS_RE.test(t) || TOKEN_RE.test(t) || hasPemBody(t);
  let redactorShapes: string[] = [];
  try {
    const body = readFileSync(redactor, 'utf8');
    const block = /_SECRET_SHAPES\s*=\s*\(([\s\S]*?)\n\)/.exec(body)?.[1] ?? '';
    redactorShapes = [...block.matchAll(/re\.compile\(r"([^"]+)"\)/g)]
      .map((m) => /^(?:\\b)?(-----BEGIN|sk-|[A-Za-z_]{2,})/.exec(m[1])?.[1] ?? '')
      .filter(Boolean);
  } catch {
    redactorShapes = [];
  }
  // Anti-vacuity: an empty list would make the loop below assert nothing at all.
  check(
    'the redactor list was READ (not silently empty)',
    redactorShapes.length >= 6,
    `found ${redactorShapes.length}`
  );
  for (const shape of redactorShapes) {
    const sample = sampleFor[shape];
    // A shape with no sample is a NEW entry in the redactor this gate has not been
    // taught -- exactly the drift being guarded against, so it fails loudly.
    check(`covers wl_store shape '${shape}'`, sample !== undefined && detects(sample));
  }
  // CONTROL: the detector must REJECT a shape it does not cover, or every line
  // above would pass against a `detects` that returns true unconditionally.
  check('CONTROL: an uncovered shape is not detected', !detects('glpat-' + 'a'.repeat(20)));

  const old = ['a.ts:PEM_BODY', 'b.ts:PEM_BODY'];
  check(
    'a NEW credential is an addition',
    baselineAdditions(old, [...old, 'c.md:AWS_KEY_ID']).join() === 'c.md:AWS_KEY_ID'
  );
  // CONTROL: or baselineAdditions could be reporting everything and still pass above.
  check('CONTROL: an unchanged set adds nothing', baselineAdditions(old, old).length === 0);
  check(
    'the write path REFUSES a growing set',
    selftestVerdict({ additions: ['c.md:AWS_KEY_ID'] })?.kind === 'would-grow'
  );
  // A TOKEN ENTRY IS PINNED TO ONE VALUE (57d37c18.1): a second token in the same file is a new finding.
  const tokA = 'sk' + '-' + 'E'.repeat(36);
  const tokB = 'sk' + '-' + 'F'.repeat(36);
  const t1 = tokenFindings('p.ts', `a ${tokA} b`);
  const t2 = tokenFindings('p.ts', `a ${tokA} b ${tokB}`);
  check(
    'a TOKEN finding carries a 12-hex value digest, never the token',
    t1.length === 1 && /^p\.ts:TOKEN:sha256=[0-9a-f]{12}$/.test(t1[0]),
    t1.join()
  );
  check(
    'a second token in a baselined file is an addition',
    baselineAdditions(t1, t2).length === 1 && !baselineAdditions(t1, t2).includes(t1[0])
  );
  // CONTROL: the same token repeated stays one finding, so a pinned fixture does not red by repetition.
  check(
    'CONTROL: a repeated token is one finding',
    tokenFindings('p.ts', `${tokA} ${tokA}`).length === 1
  );
  // AN AWS ENTRY IS PINNED TO ONE VALUE. A file-wide `<path>:AWS_KEY_ID` entry exempted every id the file would ever hold.
  const otherAwsId = 'AKIA' + 'Q7PL2MZX9RB4TN6C';
  const one = awsKeyIdFindings('w.jsonl', `{"k":"${plantedAwsId}"}`);
  const two = awsKeyIdFindings('w.jsonl', `{"k":"${plantedAwsId}"}\n{"k":"${otherAwsId}"}`);
  check(
    'an AWS finding carries a 12-hex value digest, never the id',
    one.length === 1 && /^w\.jsonl:AWS_KEY_ID:sha256=[0-9a-f]{12}$/.test(one[0]),
    one.join()
  );
  check(
    'a second, different AWS id in a baselined file is an addition',
    baselineAdditions(one, two).length === 1 && !baselineAdditions(one, two).includes(one[0]),
    baselineAdditions(one, two).join()
  );
  // CONTROL: the same id again (an append-only store repeats lines) is no new finding, or the pinned entry reds on every compaction.
  check(
    'CONTROL: the same AWS id twice in one file is one finding',
    baselineAdditions(one, awsKeyIdFindings('w.jsonl', `${plantedAwsId} ${plantedAwsId}`))
      .length === 0
  );
  // CONTROL: or the digest could be a constant and the second id would still look new by accident of order.
  check('CONTROL: two different ids get two different digests', new Set(two).size === 2);
  // CONTROL: draining must stay possible, or the backlog freezes instead of ratcheting.
  check('CONTROL: the write path ALLOWS a shrinking set', selftestVerdict({}) === null);
  // THE NOTE: every line a whole sentence group under the R18 floor, and the tracked file carries exactly the note --write-baseline writes.
  check(
    'the baseline note is whole sentences under the line floor',
    noteProblem(BASELINE_NOTE) === '',
    noteProblem(BASELINE_NOTE)
  );
  check(
    'CONTROL: a line at the floor, and a line cut mid-sentence, are each refused',
    noteProblem(['x'.repeat(NOTE_LINE_FLOOR - 1) + '.']) !== '' &&
      noteProblem(['an unfinished line']) !== '' &&
      noteProblem([]) !== ''
  );
  const trackedNote: unknown = existsSync(BASELINE)
    ? JSON.parse(readFileSync(BASELINE, 'utf8')).note
    : undefined;
  check(
    'the tracked baseline note is the note --write-baseline writes',
    JSON.stringify(trackedNote) === JSON.stringify(BASELINE_NOTE),
    'regenerate with: npx tsx scripts/gates/check-tracked-credentials.ts --write-baseline'
  );
  // Proves the ERE half of the contract: git grep must ACCEPT both patterns. Without it
  // a PCRE-only construct passes every JS assertion above and dies on the first real run.
  let prefilterOk = true;
  try {
    candidates(ROOT);
  } catch (e) {
    prefilterOk = false;
    check('prefilter accepts the patterns', false, String(e));
  }
  if (prefilterOk) check('prefilter accepts the patterns (git grep -E)', true);
  // CONTROL: and it must actually FIND a planted id, not merely fail to crash -- a
  // prefilter that matches nothing would hide every finding from the precise pass.
  check('CONTROL: the prefilter finds the fixtures it must', candidates(ROOT).length > 0);
  // CONTROL: this gate's own source must never be a finding. Without it, the next
  // person to inline a literal test key here learns about it from a red main rather
  // than from the selftest they were already running.
  check(
    "CONTROL: this gate's own source is not a finding",
    !scan(ROOT).some((id) => id.startsWith('scripts/gates/check-tracked-credentials.ts:'))
  );
  check('an empty corpus is under the floor', trackedFiles('/nonexistent').length < MIN_FILES);
  // CONTROL: the real corpus must clear it, or the floor reds every run and gets raised away.
  check('CONTROL: the real corpus clears the floor', trackedFiles(ROOT).length >= MIN_FILES);
  // CONTROL: a checked-out scanned submodule must contribute its own tracked files; the root's `git ls-files` stops at the gitlink.
  check(
    'CONTROL: a checked-out scanned submodule is in the corpus',
    SCANNED_SUBMODULES.every(
      (sub) =>
        !existsSync(join(ROOT, sub, '.git')) ||
        trackedFiles(ROOT).some((f) => f.startsWith(`${sub}/`))
    )
  );

  check(
    'the battery ran as written (at least 32 controls)',
    cases.length >= 32,
    `only ${cases.length} control(s) ran; the battery is not being executed as written`
  );
  return summarizeControls(cases);
}

function main(): number {
  if (process.argv.includes('--selftest')) return selftest();

  const seen = trackedFiles(ROOT).length;
  if (seen < MIN_FILES) {
    console.error(
      [
        `✗ VACUOUS: git ls-files returned ${seen} path(s) in ${ROOT}, floor is ${MIN_FILES}.`,
        '  The scan did not run against the real tree, so its silence means nothing.',
      ].join('\n')
    );
    return 1;
  }

  const current = scan(ROOT);

  if (process.argv.includes('--write-baseline')) {
    return commitBaseline({
      path: BASELINE,
      label: '.ci/config/tracked-credentials-baseline.json',
      noun: 'credential-shaped finding in a tracked file',
      key: KEY,
      note: BASELINE_NOTE,
      current,
      firstSeed: process.argv.includes('--first-seed'),
      read: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
      write: (p, b) => writeFileSync(p, b),
    })
      ? 0
      : 1;
  }

  const previous = readBaseline();
  const added = baselineAdditions(previous, current);
  if (added.length > 0) {
    console.error('✗ NEW credential material in TRACKED file(s):');
    for (const a of added) console.error(`    ${a}`);
    console.error('  This repo is PUBLIC, and a tracked file is served to anyone who clones it.');
    console.error('  Redaction alone does not undo that -- the value stays in git history, so');
    console.error('  ROTATE what it names. Only baseline it if it is a synthetic test fixture.');
    return 1;
  }
  const drained = previous.filter((p) => !current.includes(p));
  if (drained.length > 0) {
    console.error(
      `✗ ${drained.length} finding(s) gone -- ratchet the baseline in the same commit:`
    );
    for (const d of drained) console.error(`    ${d}`);
    console.error('  Run: npx tsx scripts/gates/check-tracked-credentials.ts --write-baseline');
    return 1;
  }
  console.log(
    `✓ tracked credentials: ${seen} tracked path(s) scanned, ${current.length} known fixture(s), none added`
  );
  return 0;
}

process.exit(main());
