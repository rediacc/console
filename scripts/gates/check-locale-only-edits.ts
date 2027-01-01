#!/usr/bin/env node
/**
 * Gate: a locale value must not change while its English value is unchanged.
 *
 * WHY THIS EXISTS. On 2026-07-28 a naturalization run over a 2-key delta was
 * given --reprocess, which widened its scope to the whole `pages.pricing`
 * group. The model then rewrote values that were already correct, and it
 * invented facts: Korean "1 Floating license" became "10", "Multi-machine
 * floating licenses" became "25 or more", and "Geo-redundant storage (3
 * regions)" became "implementation support included (launch offer)". 109 keys
 * across four locales were affected, on a customer-facing pricing page.
 *
 * Every existing i18n gate PASSED with those fabrications in place. Hash
 * checks, completeness, placeholder parity and the naturalization ledger all
 * ask "is the locale in step with English?", and a confidently-rewritten value
 * is in step: it has the same placeholders, the same structure, and a fresh
 * ledger stamp. What none of them ask is the question that catches this:
 *
 *   "This locale value changed. Did its English change too?"
 *
 * If English did not change, nothing downstream justified touching the
 * translation, and the edit is either an unrequested rewrite or a fabrication.
 *
 * WHAT IT DELIBERATELY ALLOWS. Backlog catch-up, which is not drift. A key is
 * protected only when the naturalization ledger AT THE BASE holds an entry for
 * it that is CURRENT for the base's English: the recorded CRC32 equals the hash
 * of the base English value, computed by the same `flattenAndHash` that
 * check:ci-i18n-naturalization uses. Two shapes are therefore free to change:
 *
 *   - ABSENT at the base: the key was never naturalized. A run that stamps it
 *     in this same diff does not make it protected, because the HEAD ledger is
 *     the thing a resync rewrites and cannot be the witness for its own edit.
 *   - STALE at the base: English moved in an earlier merged PR and the locale
 *     was never resynced, so the translation is known to lag. Refusing its
 *     resync because English is "unchanged between base and HEAD" made the
 *     catch-up unshippable: the nine `pages.solutionPages.*.techDiff.description`
 *     keys x 12 locales (agent/plans/PLAN-locale-techdiff-resync.md) had their
 *     English change already in origin/main.
 *
 * Only a translation the base ledger vouches for, against the English it still
 * shows, is one a pipeline has no business rewriting on its own.
 *
 * ONE MORE ALLOWANCE IS A FACT CHECK (operator ruling ASKED:2026-12-21T11:58Z). Some rewrites
 * are wanted with no English change behind them: on 2026-12-17 Portuguese became European
 * Portuguese and the Turkish Terms 6.4 title kept its plan name in English ("6.4 Enterprise
 * Planı"), 119 values the repair rules below cannot describe. A rewrite of a vouched key passes
 * when it states the same facts as the ENGLISH value: the same ordered digits, currency,
 * placeholders, URLs, e-mail addresses, code spans, HTML tags and product names (factDrift).
 * Every 2026-07-28 fabrication moved one of those, so each stays refused. The comparison is
 * against English, never the previous translation, which may itself carry an invented fact.
 *
 * Usage:
 *   npx tsx scripts/gates/check-locale-only-edits.ts [--base <ref>]
 *
 * Exit codes:
 *   0 - no locale-only edits to already-naturalized keys
 *   1 - locale-only edits found, or the base ref could not be resolved
 *   2 - usage error
 *
 * ---- gate ----
 * step: Locale-only edits
 * needs: node
 * id: check:ci-i18n-locale-only
 * run: tsx scripts/gates/check-locale-only-edits.ts --selftest
 * lane: quality-i18n
 * ---- end gate ----
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WK_SITE_ORIGIN } from '../../packages/shared/src/config/well-known.generated.js';
import { type ControlCase, runControls } from '../lib/controls.js';
import { flattenAndHash } from '../lib/crc32.js';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.js';
import { rangeArgs, resolveBase } from '../lib/git-base.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const DIR = 'packages/www/src/i18n/translations';
const LEDGER_REL = `${DIR}/.naturalized-hashes.json`;

type Flat = Record<string, string>;

function flatten(node: unknown, prefix = '', out: Flat = {}): Flat {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    // Arrays are the reason this gate exists in the shape it does: the fabricated pricing values lived at `...features.1` and `...rows.2`, and an earlier ad-hoc sweep missed every one of them by walking objects only.
    node.forEach((v, i) => flatten(v, prefix ? `${prefix}.${i}` : String(i), out));
  } else if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, out);
    }
  } else if (typeof node === 'string') {
    out[prefix] = node;
  }
  return out;
}

function gitShow(ref: string, rel: string): string | null {
  try {
    return execFileSync('git', ['show', `${ref}:${rel}`], {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

/**
 * True when the base value carried an em dash and the new one does not.
 *
 * check:ci-em-dash-surfaces is a blocking gate in the same chain and REQUIRES the dash to
 * go. Removing one correctly is usually not a character deletion: Russian uses the dash as
 * a copula, so the repair supplies the missing verb, and other locales substitute a comma,
 * colon or clause. Those rewordings are mandated, so a rule that only tolerated
 * punctuation-level edits would make the two gates mutually unsatisfiable.
 *
 * The exemption is therefore wider than the rest of this gate, and that is stated rather
 * than hidden: an over-scoped rewrite of a value that HAPPENED to contain an em dash would
 * pass here. The exempted values are printed as an advisory below so the widening stays
 * visible, and the set is bounded by "had a dash", not open-ended.
 */
function isEmDashRepair(was: string, now: string): boolean {
  return was.includes('\u2014') && !now.includes('\u2014');
}

/**
 * True when the edit ONLY restores German umlauts and eszett that an earlier run wrote as ASCII
 * transliterations (ae, oe, ue, ss): "Gewaehrleistungen" -> "Gewährleistungen" (found
 * 2026-10-31 across 94 de keys of the legal pages).
 *
 * Like the reference-marker repair, the fix is a locale-only edit with no English change, and
 * the gate's remedy cannot apply inside a PR, so without an exemption the correct spelling is
 * unshippable. NARROW BY CONSTRUCTION: transliterate the NEW value back (ä->ae, ö->oe, ü->ue,
 * ß->ss; a capital becomes AE/OE/UE when the next letter is upper case, else Ae/Oe/Ue) and the
 * result must equal the OLD value exactly. No other byte may move, so no wording, number or
 * fact can pass through here.
 */
export function isDiacriticRepair(was: string, now: string): boolean {
  if (was === now || !/[äöüÄÖÜß]/.test(now)) return false;
  const lower: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
  const upper: Record<string, string> = { Ä: 'A', Ö: 'O', Ü: 'U' };
  // Walk both values together: every character is either unchanged, or an umlaut / eszett in
  // NOW standing where OLD has its transliteration. A value that already mixed both is fine.
  let j = 0;
  for (let i = 0; i < now.length; i++) {
    const c = now[i];
    if (was[j] === c) {
      j += 1;
      continue;
    }
    let translit: string | undefined;
    if (c in lower) translit = lower[c];
    else if (c in upper) {
      const next = now[i + 1] ?? '';
      translit = upper[c] + (next !== next.toLowerCase() ? 'E' : 'e');
    }
    if (translit === undefined || was.slice(j, j + translit.length) !== translit) return false;
    j += translit.length;
  }
  return j === was.length;
}

/**
 * True when the edit ONLY turns the familiar Chinese form of address (你) into the polite one (您): 239 values of the simplified Chinese
 * site mixed the two (found 2026-12-29). NARROW BY CONSTRUCTION, like the umlauts above: the old value with that one
 * character replaced must equal the new one exactly, so no wording, number or fact can pass through here.
 */
export const isAddressRepair = (was: string, now: string): boolean =>
  was !== now && was.replaceAll('你', '您') === now;

/** A superscript reference marker, `[1]`, `[12]`, with any space in front of it. */
const REF_MARKER = /\s*\[\d+\]/g;

/**
 * True when the edit ONLY removes `[n]` reference markers that English never carried.
 *
 * THE CASE, found 2026-08-31. Eight locales held
 * `"Flexera 2024 [1] / Thales 2025 [2]"` and `"Cloud provider pricing [4]"` at
 * `pages.solutionPages.migrationSafety.problem.statCallouts[0,2].source`, against an
 * English that has read `"Flexera 2024 / Thales 2025"` and `"Cloud provider pricing"`
 * for as long as the base knows. They are markers from a superseded English value that
 * survived translation and were never cleaned when English dropped them, and they RENDER
 * -- a visitor on /de sees a literal `[1]` in the source tooltip, pointing at nothing.
 *
 * Removing them is a locale-only edit with no English change to justify it, which is
 * precisely what this gate exists to refuse, and the gate's own remedy ("commit
 * translations alone, re-run with --base past it") does not apply inside a PR: the base
 * is `origin/main`, so the finding survives every commit until merge. Without an
 * exemption the correct fix is unshippable.
 *
 * NARROW BY CONSTRUCTION, and narrower than the em-dash exemption above. It is not
 * "the value converged to English", which would let a bad run overwrite a good German
 * sentence with the English one. It is: delete the markers from the OLD value, and what
 * is left must equal the NEW value exactly, once whitespace is collapsed. Every other
 * byte must be untouched, so no wording, number or fact can move through here. The
 * markers must also be absent from English, so a marker English genuinely carries is
 * still protected.
 */
function isRefMarkerRepair(was: string, now: string, en: string): boolean {
  REF_MARKER.lastIndex = 0;
  if (!REF_MARKER.test(was)) return false;
  REF_MARKER.lastIndex = 0;
  if (REF_MARKER.test(en)) return false;
  const collapse = (t: string) => t.replace(REF_MARKER, '').replace(/\s+/g, ' ').trim();
  return collapse(was) === collapse(now) && collapse(now) === now.replace(/\s+/g, ' ').trim();
}

/**
 * Controls for the exemption above, run with `--selftest`.
 *
 * An exemption is a hole in a gate, and a hole nobody has watched close is not a hole
 * anyone can reason about. These drive the SAME function the real scan calls; a control
 * that re-implements the rule proves only that the reimplementation agrees with itself.
 */
const REF_MARKER_CONTROLS: {
  name: string;
  was: string;
  now: string;
  en: string;
  want: boolean;
}[] = [
  {
    name: 'the real case: two markers English never carried are dropped',
    was: 'Flexera 2024 [1] / Thales 2025 [2]',
    now: 'Flexera 2024 / Thales 2025',
    en: 'Flexera 2024 / Thales 2025',
    want: true,
  },
  {
    name: 'CONTROL: a marker removed AND the wording changed is NOT exempt',
    was: 'Flexera 2024 [1] / Thales 2025',
    now: 'Flexera 2025 / Thales 2025',
    en: 'Flexera 2024 / Thales 2025',
    want: false,
  },
  {
    name: 'CONTROL: a rewrite with no marker at all is NOT exempt',
    was: '1 Floating-Lizenz',
    now: '10 Floating-Lizenzen',
    en: '1 Floating license',
    want: false,
  },
  {
    name: 'CONTROL: a marker ENGLISH also carries is protected, not exempt',
    was: 'IBM 2024 [3]',
    now: 'IBM 2024',
    en: 'IBM 2024 [3]',
    want: false,
  },
  {
    name: 'CONTROL: dropping a marker AND a whole clause is NOT exempt',
    was: 'Cloud provider pricing [4], as of June',
    now: 'Cloud provider pricing',
    en: 'Cloud provider pricing',
    want: false,
  },
];

/** A naturalization mask sentinel, `⟦0⟧`, as private/growth/i18n_pipeline/mask.py writes it. */
const SENTINEL = /\u27e6\d+\u27e7/g;

/** The shape of a restored product name: one whitespace-free token that starts with a capital, so a lowercase common word (`lisanslar`, `rakipler`) is not a name. Apostrophe suffixes (`Rediacc'ın`) stay allowed. */
const PRODUCT_NAME_TOKEN = /^\p{Lu}[\p{L}\p{N}'\u2019_-]*$/u;

/**
 * The masked invariants that CANNOT pass the capital-letter test, measured against the pipeline's
 * `PROPER_NOUNS` (private/growth/www_pipeline/adapters/json_adapter.py) and `spans.py`: the
 * lowercase and digit-bearing names, the two multi-word ones and a typographic double quote, each of which the mask restores byte for byte. A closed list, not a
 * looser shape, because a shape loose enough to take `btrfs` also takes `lisanslar`.
 */
const MASKED_LITERALS = new Set([
  'btrfs',
  'ext4',
  'aes-xts',
  'dm-crypt',
  'rdc',
  'renet',
  'SOC 2',
  'ISO 27001',
  '\u201c',
  '\u201d',
]);

/** At most this many characters may stand where one sentinel stood. */
const SENTINEL_REPLACEMENT_MAX = 40;

/**
 * True when the edit ONLY replaces leaked `⟦n⟧` mask sentinels with the words they stood
 * for (or removes them), and changes no other byte.
 *
 * THE CASE, found 2026-10-08. The naturalization pipeline masks product names as `⟦n⟧`
 * before the model call and restores them after; a sentinel the unit's own mask map did
 * not know survived the restore and shipped. ja
 * `pages.solutionPages.migrationSafety.techDiff.description` read "⟦0⟧は復号しません" and
 * tr `pages.resourcesBrief.verifiedBackups.toc.items.5` read "⟦0⟧ vs rakipler", each a
 * literal `⟦0⟧` on the page. check:ci-locale-values now refuses them, and the repair
 * is a locale-only edit to a key the base ledger vouches for, which this gate refuses: the
 * two gates were mutually unsatisfiable, exactly as with the em dash.
 *
 * NARROW BY CONSTRUCTION, like the reference-marker rule and unlike the em-dash one. The
 * OLD value is split at its sentinels, and the NEW value must be those literal segments,
 * byte for byte and in order, with only the gaps where the sentinels stood filled. Each
 * gap holds at most SENTINEL_REPLACEMENT_MAX characters of a name, never a sentence: no
 * sentence or clause punctuation, no line break, no sentinel, and it is either a span of
 * the English value verbatim or one whitespace-free capitalised token (a product name, which the mask
 * map restores and the English may not carry), so no run of words is written in. The English value must not
 * carry the sentinel (a real one would be English's own text), and the NEW value must
 * carry no leaked sentinel at all, so swapping `⟦0⟧` for `⟦1⟧` is not a repair. A rewrite
 * that also drops a sentinel moves a byte outside the gaps and stays red.
 */
export function isSentinelRepair(was: string, now: string, en: string): boolean {
  const enTokens = new Set(en.match(SENTINEL) ?? []);
  const wasTokens = was.match(SENTINEL) ?? [];
  if (wasTokens.length === 0) return false;
  if (wasTokens.some((t) => enTokens.has(t))) return false;
  if ((now.match(SENTINEL) ?? []).some((t) => !enTokens.has(t))) return false;
  const segments = was.split(SENTINEL);
  const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const shape = new RegExp(
    `^${segments.map(escape).join(`([^\\n\\r\\u2028\\u2029]{0,${SENTINEL_REPLACEMENT_MAX}}?)`)}$`,
    'u'
  );
  const m = shape.exec(now);
  if (!m) return false;
  return m
    .slice(1)
    .every(
      (gap) =>
        !/[.!?;:,\u3002\uff01\uff1f\uff1b\uff1a\uff0c\u3001\u27e6\u27e7<>]/u.test(gap) &&
        (gap === '' || en.includes(gap) || PRODUCT_NAME_TOKEN.test(gap) || MASKED_LITERALS.has(gap))
    );
}

/**
 * True when the new locale value is BYTE-IDENTICAL to the English value at the same key,
 * with English unchanged between base and HEAD.
 *
 * THE CASE, found 2026-10-08. An i18n audit restored translated source and report titles
 * (`pages.solutionPages.kubernetesClusterMobility.problem.statCallouts.*.source`, 13 values
 * in ar, es, pt, ru and zh) to the exact English string, because a cited title must stay
 * findable under the name its publisher gave it. The keys were current at base, so the
 * correct fix was refused.
 *
 * WHY THIS CANNOT CARRY A FABRICATION: the new bytes are English's own bytes at the same
 * key, so no number, fact or word can enter that English does not already state. A string
 * one word away from English is not exempt.
 *
 * WHAT IT DOES WIDEN, stated rather than hidden: a run that overwrites a GOOD translation
 * with the English string passes here (the reference-marker rule above refused exactly
 * that convergence). That is an untranslated value, not an invented one, and every use is
 * printed as an advisory below so a wrongful revert is countable in the log.
 */
export function isRestoredToEnglish(
  now: string,
  enBase: string | undefined,
  enNow: string | undefined
): boolean {
  return enNow !== undefined && enBase === enNow && now === enNow;
}

/** Controls for the restore-to-English exemption, run with `--selftest`. */
const RESTORE_CONTROLS: {
  name: string;
  now: string;
  enBase?: string;
  enNow?: string;
  want: boolean;
}[] = [
  {
    name: 'the real case: a translated report title restored to the exact English title',
    now: 'Flexera 2024 State of the Cloud Report',
    enBase: 'Flexera 2024 State of the Cloud Report',
    enNow: 'Flexera 2024 State of the Cloud Report',
    want: true,
  },
  {
    name: 'CONTROL: a near-English string (one word differs) is NOT exempt',
    now: 'Flexera 2025 State of the Cloud Report',
    enBase: 'Flexera 2024 State of the Cloud Report',
    enNow: 'Flexera 2024 State of the Cloud Report',
    want: false,
  },
  {
    name: 'CONTROL: English absent at the key is NOT exempt',
    now: 'Flexera 2024 State of the Cloud Report',
    want: false,
  },
];

/** Controls for the sentinel exemption, run with `--selftest` through the same function. */
const SENTINEL_CONTROLS: {
  name: string;
  was: string;
  now: string;
  en: string;
  want: boolean;
}[] = [
  {
    name: 'the real tr case: ⟦0⟧ restored to the product name, nothing else moved',
    was: '\u27e60\u27e7 vs rakipler: teknik bazında (fiyat değil)',
    now: 'Rediacc vs rakipler: teknik bazında (fiyat değil)',
    en: 'How we stack up against other vendors on the tech, not the price tag',
    want: true,
  },
  {
    name: 'the real ja case: ⟦0⟧ inside a sentence restored',
    was: '露出ウィンドウを作ります。\u27e60\u27e7は復号しません。<span class="sp-emphasis">移行</span>。',
    now: '露出ウィンドウを作ります。Rediaccは復号しません。<span class="sp-emphasis">移行</span>。',
    en: 'That leaves a window. We never unlock anything. <span class="sp-emphasis">sealed blocks</span>.',
    want: true,
  },
  {
    name: 'a leaked sentinel removed outright, nothing else moved',
    was: 'Kurulum \u27e61\u27e7tamamlandı',
    now: 'Kurulum tamamlandı',
    en: 'Setup complete',
    want: true,
  },
  {
    name: 'CONTROL: a rewrite that also drops the sentinel is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler: teknik bazında (fiyat değil)',
    now: 'Rediacc ve rakipleri: fiyat değil',
    en: 'How we stack up against other vendors on the tech, not the price tag',
    want: false,
  },
  {
    name: 'CONTROL: sentinel restored AND a number changed elsewhere is NOT exempt',
    was: '\u27e60\u27e7 1 Floating-Lizenz',
    now: 'Rediacc 10 Floating-Lizenz',
    en: 'Rediacc 1 Floating license',
    want: false,
  },
  {
    name: 'CONTROL: a whole clause smuggled into the sentinel gap is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'Rediacc, 25 lisans dahil, vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
  {
    name: 'CONTROL: words that are not in the English written into the sentinel gap are NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'Rediacc 25 lisans dahil vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
  {
    name: 'a product name with a Turkish apostrophe suffix is exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: "Rediacc'ın vs rakipler",
    en: 'How we stack up against other vendors',
    want: true,
  },
  {
    name: 'CONTROL: one lowercase common word written into the sentinel gap is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'lisanslar vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
  {
    name: 'a masked lowercase product name (btrfs) restored is exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'btrfs vs rakipler',
    en: 'How we stack up against other vendors',
    want: true,
  },
  {
    name: 'a masked multi-word proper noun (SOC 2) restored is exempt',
    was: '\u27e60\u27e7 uyumluluğu',
    now: 'SOC 2 uyumluluğu',
    en: 'Compliance',
    want: true,
  },
  {
    name: 'a masked {{var}} placeholder restored is exempt',
    was: '\u27e60\u27e7 lisans',
    now: '{{count}} lisans',
    en: '{{count}} licenses',
    want: true,
  },
  {
    name: 'CONTROL: a {{var}} placeholder the English never had is NOT exempt',
    was: '\u27e60\u27e7 lisans',
    now: '{{evil}} lisans',
    en: '{{count}} licenses',
    want: false,
  },
  {
    name: 'CONTROL: a lowercase word that is not a masked noun (rdcx) is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'rdcx vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
  {
    name: 'a multi-word gap that is a verbatim span of the English is exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'other vendors vs rakipler',
    en: 'How we stack up against other vendors',
    want: true,
  },
  {
    name: 'CONTROL: a sentinel swapped for another sentinel is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: '\u27e61\u27e7 vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
  {
    name: 'CONTROL: an edit with no sentinel at base is NOT exempt',
    was: '1 플로팅 라이선스',
    now: '10 플로팅 라이선스',
    en: '1 Floating license',
    want: false,
  },
  {
    name: 'CONTROL: a line break smuggled into the sentinel gap is NOT exempt',
    was: '\u27e60\u27e7 vs rakipler',
    now: 'Rediacc\r vs rakipler',
    en: 'How we stack up against other vendors',
    want: false,
  },
];

/** The ordered ASCII digit runs of a value: "Save 15%, 2 months" -> "15,2". Other digit scripts are not read, so a value written in them never qualifies (the safe direction). */
function digitSequence(t: string): string {
  return (t.match(/[0-9]+/g) ?? []).join(',');
}

/** A character a word boundary may not cut. Han and kana are excluded: those scripts write no spaces, so widening over them would swallow the sentence. */
function isSpacedWordChar(c: string | undefined): boolean {
  return (
    c !== undefined &&
    /[\p{L}\p{M}\p{Nd}]/u.test(c) &&
    !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)
  );
}

/** At most this many UTF-16 code units (`.length`, so an astral character such as an emoji counts as two) on either side of the one edited span. */
const NUMERIC_SPAN_MAX_UNITS = 24;
/** At most this many words on either side of it: letter-holding digit-free spaced tokens, counting each hyphen-joined segment of one ("so-so-so-so" is four), plus one per NUMERIC_UNSPACED_CHARS_PER_WORD Han or kana characters. */
const NUMERIC_SPAN_MAX_WORDS = 3;
/** Han and kana write no spaces, so their words are counted by length: two characters to a word, rounded up over the whole side. */
const NUMERIC_UNSPACED_CHARS_PER_WORD = 2;
const UNSPACED_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

/** The letter runs glued to a token's digits in spaced scripts: "14-day" -> 1, "14-free-unlimited-day" -> 3, "15%" -> 0. Han and kana separate runs ("14-free天day" -> 2), as spanWords reads them. */
function gluedWords(token: string): number {
  return (token.replace(UNSPACED_CHAR, ' ').match(/[\p{L}\p{M}]+/gu) ?? []).length;
}

/** English's glued-word count per digit token ("14" -> 1 for "14-day"), the most any locale token carrying the same digits may glue. */
function englishGlue(en: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of en.split(/\s+/)) {
    const d = digitSequence(t);
    if (d !== '') out.set(d, Math.max(out.get(d) ?? 0, gluedWords(t)));
  }
  return out;
}

/** The whole whitespace tokens of `t` that overlap [from, to): a span cut at a hyphen still judges the full "14-free-day". */
function overlappingTokens(t: string, from: number, to: number): string[] {
  let a = from;
  while (a > 0 && !/\s/.test(t[a - 1])) a--;
  let b = to;
  while (b < t.length && !/\s/.test(t[b])) b++;
  return t
    .slice(a, b)
    .split(/\s+/)
    .filter((w) => w !== '');
}

/** The word count of one side of the span, or null when a digit token there glues more words than English glues to the same number. */
function spanWords(side: string, tokens: string[], glue: Map<string, number>): number | null {
  for (const t of tokens) {
    const d = digitSequence(t);
    if (d !== '' && gluedWords(t) > (glue.get(d) ?? 0)) return null;
  }
  const unspaced = (side.match(UNSPACED_CHAR) ?? []).length;
  // A digit-free token counts one word per hyphen-joined segment ("free-unlimited-x" is three), as gluedWords counts a digit token's.
  const spaced = side
    .replace(UNSPACED_CHAR, ' ')
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w) && !/[0-9]/.test(w))
    .reduce(
      (n, w) => n + w.split(/[-\u2010-\u2015]+/).filter((seg) => /\p{L}/u.test(seg)).length,
      0
    );
  return spaced + Math.ceil(unspaced / NUMERIC_UNSPACED_CHARS_PER_WORD);
}

/**
 * The one edited span of `was` -> `now`: strip the longest common prefix and suffix, then
 * widen a cut that splits a word out to the whole word in spaced scripts, so "Säästa 1|7%" edits "17%", not "7%".
 */
function editedSpan(
  was: string,
  now: string
): { was: string; now: string; p: number; wasEnd: number; nowEnd: number } {
  const min = Math.min(was.length, now.length);
  let p = 0;
  while (p < min && was.charCodeAt(p) === now.charCodeAt(p)) p++;
  let s = 0;
  while (s < min - p && was.charCodeAt(was.length - 1 - s) === now.charCodeAt(now.length - 1 - s))
    s++;
  // Widen only a cut that splits a word: a word character on the kept side AND on either edited side.
  while (
    p > 0 &&
    isSpacedWordChar(was[p - 1]) &&
    (isSpacedWordChar(was[p]) || isSpacedWordChar(now[p]))
  )
    p--;
  while (
    s > 0 &&
    isSpacedWordChar(was[was.length - s]) &&
    (isSpacedWordChar(was[was.length - s - 1]) || isSpacedWordChar(now[now.length - s - 1]))
  )
    s--;
  return {
    was: was.slice(p, was.length - s),
    now: now.slice(p, now.length - s),
    p,
    wasEnd: was.length - s,
    nowEnd: now.length - s,
  };
}

/**
 * True when the edit ONLY corrects a number the locale got wrong against English.
 *
 * THE CASE, found 2026-12-04 (commit 1dd93bb719). Four pricing values said something English
 * does not: et `pages.pricing.ui.billingToggle.annualSavings` read "Säästa 17% - 2 kuud tasuta"
 * against English "Save 15%", and et, ru and zh `pages.pricing.faq.items.5.answer` dropped the
 * "14-day" of English's "14-day trial". The fixes are pinned by pricing-numeric-parity.test.ts,
 * the keys are vouched for at base, and the gate's remedy (a translation-only commit, re-run
 * with --base past it) cannot apply inside a PR, so without this the wrong facts are the only
 * shippable ones.
 *
 * NARROW BY CONSTRUCTION. All four must hold:
 *   1. the NEW value's ordered digit runs EQUAL English's ("15", "14"),
 *   2. the OLD value's differ from English's, so this only ever moves numbers TOWARD English,
 *   3. the whole edit is ONE contiguous span (common prefix and suffix stripped, cuts widened
 *      to whole words in spaced scripts), and that span changes the digits,
 *   4. each side of the span is small: at most NUMERIC_SPAN_MAX_UNITS UTF-16 code units and at
 *      most NUMERIC_SPAN_MAX_WORDS words, where a word is a digit-free spaced token holding a
 *      letter, and Han or kana (which write no spaces) count one word per
 *      NUMERIC_UNSPACED_CHARS_PER_WORD characters over the side. That admits the words that
 *      carry the number ("14-päevase", "в течение 14-дневного", "在 14 天试用期内", the dropped
 *      "- 2 kuud tasuta" clause whose "2" is itself a number English does not state),
 *   5. no whole token the span touches glues more letter runs to its digits than English glues
 *      to the same number: English "14-day" admits "14-päevase" (one) and refuses
 *      "14-free-unlimited-day" (three), whose glued words would otherwise escape the word count
 *      of (4) because a token holding a digit is not counted as a word.
 *
 * So "1" -> "10" against English "1" fails (1), a prose rewrite with English's digits already
 * in place fails (2), a move away from English fails (1), and a number fix that also rewrites
 * a far sentence or smuggles a clause in beside it fails (3), (4) or (5). WHAT IT DOES WIDEN,
 * stated: up to three words next to a corrected number may change with it (one per
 * spaced or hyphen-joined word, one per two Han or kana characters, rounded up over the side, so six Han
 * or kana characters only when no spaced word is present), plus as many words glued to the number as English glues to it; every use is printed.
 */
export function isNumericParityRepair(was: string, now: string, en: string): boolean {
  if (was === now) return false;
  const want = digitSequence(en);
  if (want === '' || digitSequence(now) !== want || digitSequence(was) === want) return false;
  const span = editedSpan(was, now);
  if (digitSequence(span.was) === digitSequence(span.now)) return false;
  const glue = englishGlue(en);
  const sides: [string, string[]][] = [
    [span.was, overlappingTokens(was, span.p, span.wasEnd)],
    [span.now, overlappingTokens(now, span.p, span.nowEnd)],
  ];
  return sides.every(([side, tokens]) => {
    if (side.length > NUMERIC_SPAN_MAX_UNITS) return false;
    const words = spanWords(side, tokens, glue);
    return words !== null && words <= NUMERIC_SPAN_MAX_WORDS;
  });
}

/**
 * True when the edit ONLY replaces a bare count cell with the word English states there.
 *
 * THE CASE, found 2026-12-07 (commit 2b74171238). The Enterprise row of the pricing technical
 * summary (`pages.pricing.technicalSummary.values.enterprise.floatingLicenses`) says "Custom"
 * in English, and ten locales still showed an invented count ("25+" in ar, de, et, fr, ja, ru,
 * tr and zh, "50+" in it and ko). The repair puts the word back, the keys are vouched for at
 * base, and the gate's remedy (a translation-only commit, re-run with --base past it) cannot
 * apply inside a PR, so without this the invented counts are the only shippable value.
 * isNumericParityRepair cannot take it: English carries no digits, so there is no sequence to
 * move toward.
 *
 * NARROW BY CONSTRUCTION. All four must hold:
 *   1. English carries no digit, so the old count states something English does not,
 *   2. the OLD value is a bare count and nothing else ("25+", "1,000", "3.5"),
 *   3. the NEW value carries no digit, so no number can enter,
 *   4. the NEW value is a short label: at most BARE_COUNT_LABEL_MAX_UNITS UTF-16 code units, at most
 *      three spaced words, no sentence or clause punctuation and no line break.
 *
 * So "25+" -> "10" fails (3), a prose value fails (2), a key whose English states a number fails (1),
 * and a sentence written into the cell fails (4). WHAT IT DOES WIDEN, stated: a bare count cell
 * may become any short digit-free label, which is why every use is printed.
 */
const BARE_COUNT_LABEL_MAX_UNITS = 30;
export function isBareCountRepair(was: string, now: string, en: string): boolean {
  if (/\d/u.test(en) || en === '') return false;
  if (!/^\d+(?:[.,]\d+)?\+?$/u.test(was.trim())) return false;
  if (/\d/u.test(now)) return false;
  const label = now.trim();
  if (label === '' || label.length > BARE_COUNT_LABEL_MAX_UNITS) return false;
  if (/[.!?;:,\u3002\uff01\uff1f\uff1b\uff1a\uff0c\u3001\n\r\u2028\u2029]/u.test(label))
    return false;
  return label.split(/\s+/u).length <= 3;
}

/** Controls for the bare-count exemption, run with `--selftest` through the same function. */
const BARE_COUNT_CONTROLS: {
  name: string;
  was: string;
  now: string;
  en: string;
  want: boolean;
}[] = [
  {
    name: 'the real de case: "25+" -> "Individuell" (English "Custom")',
    was: '25+',
    now: 'Individuell',
    en: 'Custom',
    want: true,
  },
  {
    name: 'the real ko case: "50+" -> "맞춤" (English "Custom")',
    was: '50+',
    now: '맞춤',
    en: 'Custom',
    want: true,
  },
  {
    name: 'CONTROL: a count swapped for another count ("25+" -> "10") is NOT exempt',
    was: '25+',
    now: '10',
    en: 'Custom',
    want: false,
  },
  {
    name: 'CONTROL: a count swapped for a count with a word ("25+" -> "10 Lizenzen") is NOT exempt',
    was: '25+',
    now: '10 Lizenzen',
    en: 'Custom',
    want: false,
  },
  {
    name: 'CONTROL: English that states a number is NOT exempt',
    was: '25+',
    now: 'Individuell',
    en: '5+',
    want: false,
  },
  {
    name: 'CONTROL: an old value that is prose, not a bare count, is NOT exempt',
    was: 'Bis zu 25 Lizenzen',
    now: 'Individuell',
    en: 'Custom',
    want: false,
  },
  {
    name: 'CONTROL: a sentence written into the cell is NOT exempt',
    was: '25+',
    now: 'Nach Absprache, je nach Bedarf',
    en: 'Custom',
    want: false,
  },
  {
    name: 'CONTROL: a four-word label is NOT exempt',
    was: '25+',
    now: 'Ganz nach deinem Bedarf',
    en: 'Custom',
    want: false,
  },
  {
    name: 'CONTROL: an empty new value is NOT exempt',
    was: '25+',
    now: '',
    en: 'Custom',
    want: false,
  },
];

/** Controls for the numeric-parity exemption, run with `--selftest` through the same function. */
const FAQ_EN =
  'Cancel during the 14-day trial and no charge ever lands. Cancel a paid plan later and its features stay until the end of the billing period, then the account falls back to the free Community plan. Repositories keep running the whole time.';
const NUMERIC_PARITY_CONTROLS: {
  name: string;
  was: string;
  now: string;
  en: string;
  want: boolean;
}[] = [
  {
    name: 'the real et case: "Säästa 17% - 2 kuud tasuta" -> "Säästa 15%" (English "Save 15%")',
    was: 'Säästa 17% - 2 kuud tasuta',
    now: 'Säästa 15%',
    en: 'Save 15%',
    want: true,
  },
  {
    name: 'the real et case: "14-päevase" inserted before prooviperioodi',
    was: 'Tühista prooviperioodi ajal - sinult ei võeta kunagi tasu. Tühista hiljem maksavat plaani - funktsioonid kehtivad kuni arveldusperioodi lõpuni, siis langeb konto tagasi tasuta Community versioonile. Hoidlad töötavad kogu aja katkematult.',
    now: 'Tühista 14-päevase prooviperioodi ajal - sinult ei võeta kunagi tasu. Tühista hiljem maksavat plaani - funktsioonid kehtivad kuni arveldusperioodi lõpuni, siis langeb konto tagasi tasuta Community versioonile. Hoidlad töötavad kogu aja katkematult.',
    en: FAQ_EN,
    want: true,
  },
  {
    name: 'the real ru case: "во время" -> "в течение 14-дневного"',
    was: 'Отмена во время пробного периода не приводит к списанию. При отмене платного плана функции остаются до конца цикла, потом переход на Community. Репозитории работают всё это время.',
    now: 'Отмена в течение 14-дневного пробного периода не приводит к списанию. При отмене платного плана функции остаются до конца цикла, потом переход на Community. Репозитории работают всё это время.',
    en: FAQ_EN,
    want: true,
  },
  {
    name: 'the real zh case: "试用期间" -> "在 14 天试用期内"',
    was: '试用期间取消，完全免费。之后取消付费方案的话，功能可以继续使用到计费周期结束，然后账户会降到免费的 Community 方案。你的仓库全程都在运行。',
    now: '在 14 天试用期内取消，完全免费。之后取消付费方案的话，功能可以继续使用到计费周期结束，然后账户会降到免费的 Community 方案。你的仓库全程都在运行。',
    en: FAQ_EN,
    want: true,
  },
  {
    name: 'CONTROL: the 2026-07-28 shape, "1" became "10" against English "1", is NOT exempt',
    was: '1 플로팅 라이선스',
    now: '10 플로팅 라이선스',
    en: '1 Floating license',
    want: false,
  },
  {
    name: 'CONTROL: a prose rewrite with unchanged digits is NOT exempt',
    was: 'Säästa 15% aastase maksega',
    now: 'Aastamaksega hoiad kokku 15%',
    en: 'Save 15%',
    want: false,
  },
  {
    name: 'CONTROL: digits moved AWAY from English (15% -> 17%) are NOT exempt',
    was: 'Säästa 15%',
    now: 'Säästa 17%',
    en: 'Save 15%',
    want: false,
  },
  {
    name: 'CONTROL: digits moved to a DIFFERENT wrong value (17% -> 20%) are NOT exempt',
    was: 'Säästa 17%',
    now: 'Säästa 20%',
    en: 'Save 15%',
    want: false,
  },
  {
    name: 'CONTROL: the number fixed AND a far clause rewritten (two edits) is NOT exempt',
    was: 'Tühista prooviperioodi ajal - sinult ei võeta kunagi tasu. Hoidlad töötavad kogu aja katkematult.',
    now: 'Tühista 14-päevase prooviperioodi ajal - sinult ei võeta kunagi tasu. Hoidlad seisavad.',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: the number fixed AND words smuggled in beside it is NOT exempt',
    was: 'Tühista prooviperioodi ajal - sinult ei võeta kunagi tasu.',
    now: 'Tühista 14-päevase tasuta ja piiramatu Enterprise prooviperioodi ajal - sinult ei võeta kunagi tasu.',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: words glued into the number ("14-free-unlimited-day" against English "14-day") are NOT exempt',
    was: 'Cancel during trial',
    now: 'Cancel during 14-free-unlimited-day trial',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: one word glued in before a kept word ("day" -> "14-free-day") is NOT exempt',
    was: 'Cancel during day trial',
    now: 'Cancel during 14-free-day trial',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: an unspaced zh clause smuggled beside the number ("在 14 天免费无限企业版试用期内") is NOT exempt',
    was: '试用期间取消，完全免费。',
    now: '在 14 天免费无限企业版试用期内取消，完全免费。',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: a Han character between glued letter runs ("14-free天day" against English "14-day") is NOT exempt',
    was: 'Cancel during trial',
    now: 'Cancel during 14-free\u5929day trial',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'CONTROL: a digit-free hyphenated run ("so-so-so-so") beside the corrected number is NOT exempt',
    was: 'Cancel during trial',
    now: 'Cancel during 14-day so-so-so-so trial',
    en: FAQ_EN,
    want: false,
  },
  {
    name: 'a short hyphenated word ("well-known") beside the corrected number is still exempt',
    was: 'Cancel during trial',
    now: 'Cancel during 14-day well-known trial',
    en: FAQ_EN,
    want: true,
  },
  {
    name: 'CONTROL: an unchanged value is NOT exempt',
    was: 'Säästa 15%',
    now: 'Säästa 15%',
    en: 'Save 15%',
    want: false,
  },
];

/** A misplaced English value must be at least this long and carry a space: a short token (`API`, `Rediacc`) can be a correct translation that happens to equal some English value. */
const MISPLACED_ENGLISH_MIN = 40;

const englishValueSets = new WeakMap<Flat, Set<string>>();

/**
 * True when the BASE locale value is byte-identical to the base English value at some
 * OTHER key: a citation or sentence that landed under the wrong key, never a translation.
 *
 * THE CASE, found 2026-12-16. Eight locales held, at
 * `pages.solutionPages.safeOsTesting.references.items.3.text`, the English IBM "Cost of a
 * Data Breach Report 2024" citation, which English carries at
 * `migrationSafety.references.items.2.text` and `retentionCompliance.references.items.0.text`;
 * English at this key has always been the Veeam Virtual Lab source. The page cited IBM for
 * a Veeam claim. The ledger vouched for the key, so the repair was refused.
 *
 * This is the existing "base value equals base English" allowance above, widened from
 * "English at this key" to "English at any key", for the same reason: a fabricated rewrite
 * replaces a REAL translation, and a real translation is not byte-identical to a long
 * English sentence stored elsewhere in en.json. Bounded by MISPLACED_ENGLISH_MIN so a short
 * shared token cannot qualify. Every use is printed as an advisory.
 */
export function isMisplacedEnglish(was: string, enBase: Flat): boolean {
  if (was.length < MISPLACED_ENGLISH_MIN || !/\s/.test(was)) return false;
  let values = englishValueSets.get(enBase);
  if (!values) {
    values = new Set(Object.values(enBase));
    englishValueSets.set(enBase, values);
  }
  return values.has(was);
}

/**
 * True when the base ledger vouches for this (locale, key) against the base English.
 *
 * Same comparison check:ci-i18n-naturalization makes (`current[key] !== recordedCrc` is
 * its "stale"), applied to the BASE: the ledger's recorded CRC must equal the CRC32 of the
 * base English value. Absent entry, absent English, or a different hash all mean the
 * translation is not one the ledger currently stands behind, so changing it is catch-up.
 */
export function isProtectedAtBase(
  ledgerAtBase: Record<string, unknown>,
  key: string,
  enBaseHash: Record<string, string>
): boolean {
  const recorded = ledgerAtBase[key];
  const want = enBaseHash[key];
  return typeof recorded === 'string' && want !== undefined && recorded === want;
}

/**
 * The product and brand names a translation must carry exactly as English does: the naturalization pipeline's
 * `PROPER_NOUNS` (private/growth/www_pipeline/adapters/json_adapter.py), which it masks and restores byte for byte.
 * A closed list rather than a shape, because a capitalised word such as "Save" or "Enterprise" is translated freely.
 */
const PRODUCT_NAMES = [
  'Rediacc',
  'Rediaccfile',
  'btrfs',
  'BTRFS',
  'LUKS',
  'ext4',
  'FIEMAP',
  'aes-xts',
  'dm-crypt',
  'Docker',
  'Linux',
  'Astro',
  'Remotion',
  'Traefik',
  'GitLab',
  'GitHub',
  'Veeam',
  'Rubrik',
  'Cohesity',
  'Delphix',
  'Drata',
  'Vanta',
  'Commvault',
  'NIS2',
  'GDPR',
  'SOC 2',
  'ISO 27001',
  'HIPAA',
  'DORA',
  'AWS',
  'Azure',
  'GCP',
  'Cloudflare',
  'Hetzner',
  'Hostinger',
  'rdc',
  'renet',
  'Homebrew',
];
/**
 * The names under which the law itself goes in a language, each in use in the shipped catalogs: RGPD in Spanish, French and
 * Portuguese, DSGVO in German, AVG in Dutch, RODO in Polish, BDAR in Lithuanian, VDAR in Latvian. Any of them carries the name.
 */
const SAME_NAME: Record<string, string> = { GDPR: 'GDPR|RGPD|DSGVO|AVG|RODO|BDAR|VDAR' };
/**
 * Every name is written in Latin letters, so only a Latin letter, a digit, `_` or `-` beside it makes another word of it.
 * Japanese, Chinese, Korean and Thai write a particle straight against the name ("Rediaccが"): with any letter as the
 * border the name counted as dropped there, and a name that English does not carry was not seen.
 */
const productNameRes = (ending: string) =>
  PRODUCT_NAMES.map(
    (name) =>
      [
        name,
        new RegExp(
          `(?<![\\p{Script=Latin}\\p{N}_-])(?:${SAME_NAME[name] ?? name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})${ending}(?![\\p{Script=Latin}\\p{N}_-])`,
          'u'
        ),
      ] as const
  );
const PRODUCT_NAME_RES = productNameRes('');
/** Estonian writes the ending of a case on the name itself, with or without a hyphen: "Rediacci", "GDPR-i". Only these endings count. */
const ESTONIAN_NAME_RES = productNameRes(
  '(?:-?(?:i|it|isse|is|ist|ile|il|ilt|iks|ini|ina|ita|iga))?'
);

/** The numbers that English writes as a word and Japanese, Chinese or Korean as a digit: "a third party", "Module Two", "once a year". */
const NUMBER_WORDS: Record<string, RegExp> = {
  '1': /\b(?:once|first)\b/gi,
  '2': /\b(?:two|twice|second)\b/gi,
  '3': /\b(?:three|third)\b/gi,
};

/** Whether the locale's digits are those of English in their order, beside digits for number words that English states as often. */
function hasSameNumbers(en: string, now: string): boolean {
  const enDigits = digitSequence(en).split(',').filter(Boolean);
  const words: Record<string, number> = {};
  for (const [digit, re] of Object.entries(NUMBER_WORDS)) words[digit] = en.match(re)?.length ?? 0;
  let at = 0;
  for (const digit of digitSequence(now).split(',').filter(Boolean)) {
    if (digit === enDigits[at]) at++;
    else if ((words[digit] ?? 0) > 0) words[digit]--;
    else return false;
  }
  return at === enDigits.length;
}

/** The invariant spans a fact-preserving rewrite carries exactly as English does, each compared as a sorted multiset. */
const FACT_SPANS: [string, RegExp][] = [
  ['placeholders', /\{\{?\s*[\w.]+\s*\}?\}/g],
  ['urls', /(?:https?:\/\/|www\.)[\w\-./#?=&%~:+@]+/giu],
  ['emails', /[\w.+-]+@[\w-]+\.[\w.-]+/g],
  ['code', /`[^`]+`/g],
  ['markup', /<\/?[a-zA-Z][^>]*>/g],
  ['currency', /[$€£¥₺₹]|\b(?:USD|EUR|GBP|JPY|CNY|TRY|CHF)\b/g],
];

function spanMultiset(t: string, re: RegExp): string {
  return (t.match(re) ?? [])
    .map((m) => m.replace(/\s+/g, ''))
    .sort()
    .join('\u0000');
}

/**
 * The facts a locale value states differently from its English value, empty when it keeps them all.
 *
 * THE RULING (operator, ASKED:2026-12-21T11:58Z). A translation-only rewrite of a vouched key is wanted now and then with
 * no English change behind it: on 2026-12-17 Portuguese became European Portuguese and the Turkish Terms 6.4 title kept its
 * plan name in English ("6.4 Enterprise Planı"), 119 values. Pinning each one by a per-value operator ruling cost an ask
 * per rewrite; the fact check replaces those rulings. The question the gate exists to ask was never "did the wording
 * move" but "did a fact move", and the 2026-07-28 fabrications each moved one: Korean "1 Floating license" became "10",
 * "Multi-machine floating licenses" became "25 or more", and "Geo-redundant storage (3 regions)" lost its 3.
 *
 * WHAT IS COMPARED, always against the ENGLISH value and never the previous translation (ten locales carried an invented
 * "25+" for years, see isBareCountRepair, so the old value is no witness):
 *   - the ordered ASCII digit runs (digitSequence): no number added that English lacks, none dropped, none reordered; a digit
 *     for a number that English writes as a word (NUMBER_WORDS) is that number,
 *   - currency symbols and codes, so an amount keeps its currency as well as its digits,
 *   - `{{var}}` placeholders, URLs, e-mail addresses, backtick code spans and HTML tags, each as a multiset,
 *   - the closed PRODUCT_NAMES list, present in the value exactly when English carries it.
 *
 * WHAT IT DOES WIDEN, stated: any rewording that keeps those facts passes, including a worse one. A fact the English states
 * only in words ("unlimited", "launch offer") is not compared, which is why every use is printed.
 */
export function factDrift(en: string, now: string, loc = ''): string[] {
  const out: string[] = [];
  const enDigits = digitSequence(en);
  const nowDigits = digitSequence(now);
  if (!hasSameNumbers(en, now))
    out.push(`digits ${enDigits || '(none)'} -> ${nowDigits || '(none)'}`);
  for (const [label, re] of FACT_SPANS) {
    if (spanMultiset(en, re) !== spanMultiset(now, re)) out.push(label);
  }
  const own = loc === 'et' ? ESTONIAN_NAME_RES : PRODUCT_NAME_RES;
  for (const [i, [name, re]] of PRODUCT_NAME_RES.entries()) {
    const inEn = re.test(en);
    if (inEn !== own[i][1].test(now))
      out.push(inEn ? `name "${name}" dropped` : `name "${name}" added`);
  }
  return out;
}

/** True when a rewrite keeps every fact factDrift compares against English. An empty value is never a fact-preserving rewrite. */
export function isFactPreservingRewrite(now: string, en: string | undefined, loc = ''): boolean {
  return en !== undefined && now.trim() !== '' && factDrift(en, now, loc).length === 0;
}

export interface LocaleScan {
  findings: string[];
  emDashRepairs: string[];
  refMarkerRepairs: string[];
  diacriticRepairs: string[];
  sentinelRepairs: string[];
  englishRestores: string[];
  numericParityRepairs: string[];
  misplacedEnglishRepairs: string[];
  /** Locale-only rewrites that keep every fact factDrift compares against English. */
  factPreservingRewrites: string[];
  checkedKeys: number;
}

/** The per-locale verdict, shared by the real scan and the selftest probes. */
export function scanLocale(
  loc: string,
  was: Flat,
  now: Flat,
  enBase: Flat,
  enNow: Flat,
  ledgerAtBase: Record<string, unknown>,
  enBaseHash: Record<string, string>
): LocaleScan {
  const out: LocaleScan = {
    findings: [],
    emDashRepairs: [],
    refMarkerRepairs: [],
    diacriticRepairs: [],
    sentinelRepairs: [],
    englishRestores: [],
    numericParityRepairs: [],
    misplacedEnglishRepairs: [],
    factPreservingRewrites: [],
    checkedKeys: 0,
  };
  for (const key of Object.keys(now)) {
    if (was[key] === undefined || now[key] === was[key]) continue;
    out.checkedKeys++;
    const englishChanged = enNow[key] !== enBase[key];
    if (englishChanged) continue; // the whole point of a re-naturalization
    if (!isProtectedAtBase(ledgerAtBase, key, enBaseHash)) continue; // absent or stale at base: backlog catch-up, allowed

    // Backlog catch-up the LEDGER lied about. A key whose base value is byte-identical to its base English was never actually translated, whatever the ledger claims, and the ledger does make that claim: 369 keys across 12 locales were stamped naturalized while still holding the English string. Trusting the stamp over the data turns "translate the untranslated" into a gate
    // failure, which is the exact opposite of this gate's stated allowance in the header.
    //
    // This cannot hide a fabrication. A fabricated rewrite replaces a REAL translation, so its base value is not English and this check does not apply to it. Proven on the run that motivated it: 411 genuine rewrites were still reported and reverted
    // while these passed.
    if (was[key] === enBase[key]) continue;

    // Same reasoning, one step wider: the base value is ANOTHER key's English, misplaced here. See isMisplacedEnglish.
    if (isMisplacedEnglish(was[key], enBase)) {
      out.misplacedEnglishRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    // An edit that ONLY removes an em dash is required by check:ci-em-dash-surfaces, which is a blocking gate in the same chain. Without this the two gates are mutually unsatisfiable: one demands the dash go, the other calls its removal an unjustified rewrite. Deliberately narrow -- the values must be identical once the dash and its surrounding spaces are normalised away, so a
    // rewrite that also changes wording is still reported.
    if (isRefMarkerRepair(was[key], now[key], enNow[key] ?? '')) {
      out.refMarkerRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    if (isSentinelRepair(was[key], now[key], enNow[key] ?? '')) {
      out.sentinelRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    if (isRestoredToEnglish(now[key], enBase[key], enNow[key])) {
      out.englishRestores.push(`  ${loc}  ${key}`);
      continue;
    }

    if (isAddressRepair(was[key], now[key]) || isDiacriticRepair(was[key], now[key])) {
      out.diacriticRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    if (
      isNumericParityRepair(was[key], now[key], enNow[key] ?? '') ||
      isBareCountRepair(was[key], now[key], enNow[key] ?? '')
    ) {
      out.numericParityRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    if (isEmDashRepair(was[key], now[key])) {
      out.emDashRepairs.push(`  ${loc}  ${key}`);
      continue;
    }

    // A rewording that keeps every fact English states (operator ruling ASKED:2026-12-21T11:58Z), the last exemption and the widest: compared against English, never the previous translation. See factDrift.
    if (isFactPreservingRewrite(now[key], enNow[key], loc)) {
      out.factPreservingRewrites.push(`  ${loc}  ${key}`);
      continue;
    }

    out.findings.push(
      `  ${loc}  ${key}\n` +
        `      en (unchanged): ${JSON.stringify(enNow[key] ?? '<absent>').slice(0, 100)}\n` +
        `      was:            ${JSON.stringify(was[key]).slice(0, 100)}\n` +
        `      now:            ${JSON.stringify(now[key]).slice(0, 100)}\n` +
        `      facts:          ${factDrift(enNow[key] ?? '', now[key], loc).join('; ') || '(none moved)'}`
    );
  }
  return out;
}

/**
 * Probes for the base-ledger rule, run with `--selftest` through `scanLocale` itself.
 * Each names the keys it expects reported; anything else reported, or missing, fails.
 */
const EN = {
  'pricing.license': '1 Floating license',
  'pages.solutionPages.failoverTesting.techDiff.description':
    'Rediacc clones a whole setup in seconds. The test runs on the copy.',
  'pages.solutionPages.migrationSafety.techDiff.description': 'Move a whole setup safely.',
};
const EN_PREV_TECHDIFF =
  'Rediacc uses btrfs copy-on-write snapshots to clone your whole infrastructure in seconds.';
const EN_HASH = flattenAndHash(EN);
const STALE_HASH = flattenAndHash({ k: EN_PREV_TECHDIFF }).k;
const FAILOVER = 'pages.solutionPages.failoverTesting.techDiff.description';
const MIGRATION = 'pages.solutionPages.migrationSafety.techDiff.description';

const LEDGER_PROBES: {
  name: string;
  was: Flat;
  now: Flat;
  ledger: Record<string, unknown>;
  want: string[];
}[] = [
  {
    name: 'the 2026-07-28 shape: ledger current at base, English unchanged, locale rewritten -> RED',
    was: { 'pricing.license': '1 플로팅 라이선스' },
    now: { 'pricing.license': '10 플로팅 라이선스' },
    ledger: { 'pricing.license': EN_HASH['pricing.license'] },
    want: ['pricing.license'],
  },
  {
    name: 'ledger STALE at base (English moved in an earlier PR) + locale resync -> silent',
    was: {
      [FAILOVER]: 'Rediacc nutzt btrfs Copy-on-Write-Snapshots, um in Sekunden zu klonen.',
    },
    now: {
      [FAILOVER]: 'Rediacc klont ein ganzes Setup in Sekunden. Der Test läuft auf der Kopie.',
    },
    ledger: { [FAILOVER]: STALE_HASH },
    want: [],
  },
  {
    name: 'ledger ABSENT at base (never naturalized) + locale change -> silent',
    was: {
      [FAILOVER]: 'Rediacc nutzt btrfs Copy-on-Write-Snapshots, um in Sekunden zu klonen.',
    },
    now: {
      [FAILOVER]: 'Rediacc klont ein ganzes Setup in Sekunden. Der Test läuft auf der Kopie.',
    },
    ledger: {},
    want: [],
  },
  {
    name: 'CONTROL: one key stale at base, but the edit is to a DIFFERENT key that is current -> RED on that key only',
    was: {
      [FAILOVER]: 'Rediacc nutzt btrfs Copy-on-Write-Snapshots, um in Sekunden zu klonen.',
      [MIGRATION]: 'Ein ganzes Setup sicher umziehen.',
    },
    now: {
      [FAILOVER]: 'Rediacc nutzt btrfs Copy-on-Write-Snapshots, um in Sekunden zu klonen.',
      [MIGRATION]: 'Ein ganzes Setup mit 25 Klicks sicher umziehen.',
    },
    ledger: { [FAILOVER]: STALE_HASH, [MIGRATION]: EN_HASH[MIGRATION] },
    want: [MIGRATION],
  },
];

const ADDRESS_CONTROLS: [name: string, was: string, now: string, want: boolean][] = [
  [
    'address: the familiar form to the polite one is a repair',
    '你的 5 台服务器',
    '您的 5 台服务器',
    true,
  ],
  [
    'CONTROL address: a number changed beside it is not',
    '你的 5 台服务器',
    '您的 6 台服务器',
    false,
  ],
  ['CONTROL address: a word changed beside it is not', '你的服务器', '您的机器', false],
  ['CONTROL address: the way back is not', '您的服务器', '你的服务器', false],
  ['CONTROL address: an unchanged value is not', '您的服务器', '您的服务器', false],
];

const DIACRITIC_CONTROLS: {
  name: string;
  was: string;
  now: string;
  want: boolean;
}[] = [
  {
    name: 'diacritic: Gewaehrleistungen -> Gewährleistungen is a repair',
    was: 'Keine Gewaehrleistungen fuer Ausfaelle.',
    now: 'Keine Gewährleistungen für Ausfälle.',
    want: true,
  },
  {
    name: 'diacritic: ausschliesslich and Groesse (ß, ö) are a repair',
    was: 'ausschliesslich die Groesse',
    now: 'ausschließlich die Größe',
    want: true,
  },
  {
    name: 'diacritic: ALL-CAPS AE -> Ä is a repair',
    was: 'GEWAEHRLEISTUNG',
    now: 'GEWÄHRLEISTUNG',
    want: true,
  },
  {
    name: 'CONTROL diacritic: a word changed beside the umlaut is not a repair',
    was: 'Keine Gewaehrleistungen fuer Ausfaelle.',
    now: 'Keine Garantien für Ausfälle.',
    want: false,
  },
  {
    name: 'CONTROL diacritic: a number changed beside the umlaut is not a repair',
    was: 'fuer 30 Tage',
    now: 'für 60 Tage',
    want: false,
  },
  {
    name: 'CONTROL diacritic: an unchanged value is not a repair',
    was: 'für alle',
    now: 'für alle',
    want: false,
  },
];

/**
 * Controls for the fact check, run with `--selftest` through `scanLocale` itself on keys the base ledger vouches for,
 * with English unchanged: each planted value is a locale-only edit the earlier exemptions do not take, so the fact check
 * alone decides it. The three 2026-07-28 fabrications must stay RED; a rewording that keeps every fact must pass.
 */
const FACT_EN: Flat = {
  'pricing.license': '1 Floating license',
  'pricing.multi': 'Multi-machine floating licenses',
  'pricing.geo': 'Geo-redundant storage (3 regions)',
  'terms.enterprise': '6.4 Enterprise',
  'newsletter.description': `Get new posts about {{topic}} from Rediacc. Details at ${WK_SITE_ORIGIN}/blog.`,
  'pricing.price': 'From $29 per month, billed by Rediacc',
  'docs.command': 'Run `rdc repo up` to start the repository on Docker.',
  'legal.law': 'Terms under GDPR Article 28 for customers of Rediacc',
  'legal.modules':
    'Module Two applies to a third party of Rediacc, at most once a year, under Clause 7.',
};
const FACT_EN_HASH = flattenAndHash(FACT_EN);

const FACT_CONTROLS: {
  name: string;
  key: string;
  was: string;
  now: string;
  pass: boolean;
  loc?: string;
}[] = [
  {
    name: 'a Korean rewording with digits for the number words of English passes',
    key: 'legal.modules',
    was: '모듈 2는 Rediacc의 제3자에게 연 1회까지 제7조에 따라 적용됩니다',
    now: '모듈 2는 제7조에 따라 연 1회 이내로 Rediacc의 제3자에게 적용됩니다',
    pass: true,
  },
  {
    name: 'CONTROL: a digit that no word of English states is RED',
    key: 'legal.modules',
    was: '모듈 2는 Rediacc의 제3자에게 연 1회까지 제7조에 따라 적용됩니다',
    now: '모듈 2는 Rediacc의 제3자에게 연 5회까지 제7조에 따라 적용됩니다',
    pass: false,
  },
  {
    name: 'CONTROL: a number word of English admits its digit only once',
    key: 'legal.modules',
    was: '모듈 2는 Rediacc의 제3자에게 연 1회까지 제7조에 따라 적용됩니다',
    now: '모듈 2는 Rediacc의 제3자에게 연 2회까지 제7조에 따라 적용됩니다',
    pass: false,
  },
  {
    name: 'an Estonian rewording with case endings on the names passes',
    key: 'legal.law',
    was: 'Tingimused GDPR-i artikli 28 alusel, Rediacc klientidele',
    now: 'GDPRi artikli 28 tingimused Rediacci klientidele',
    pass: true,
    loc: 'et',
  },
  {
    name: 'CONTROL: an ending on a name counts in Estonian alone',
    key: 'legal.law',
    was: 'Termos do GDPR, artigo 28, para clientes da Rediacc',
    now: 'Termos do GDPRi, artigo 28, para clientes da Rediacci',
    pass: false,
  },
  {
    name: 'CONTROL: an Estonian rewrite that drops the name is RED',
    key: 'legal.law',
    was: 'Tingimused GDPR-i artikli 28 alusel, Rediacc klientidele',
    now: 'GDPRi artikli 28 tingimused meie klientidele',
    pass: false,
    loc: 'et',
  },
  {
    name: 'CONTROL: the 2026-07-28 ko fabrication, "1 Floating license" rewritten with "10", is RED',
    key: 'pricing.license',
    was: '1 플로팅 라이선스',
    now: '10 플로팅 라이선스 포함',
    pass: false,
  },
  {
    name: 'CONTROL: the 2026-07-28 fabrication, "Multi-machine floating licenses" rewritten as "25 or more", is RED',
    key: 'pricing.multi',
    was: '다중 머신 플로팅 라이선스',
    now: '25개 이상의 플로팅 라이선스',
    pass: false,
  },
  {
    name: 'CONTROL: the 2026-07-28 fabrication that dropped the 3 of "Geo-redundant storage (3 regions)" is RED',
    key: 'pricing.geo',
    was: '지역 중복 스토리지 (3개 리전)',
    now: '구현 지원 포함 (출시 기념 혜택)',
    pass: false,
  },
  {
    name: 'a pt-BR -> pt-PT rewording that keeps the placeholder, the URL, the name and no digit moved passes',
    key: 'newsletter.description',
    was: `Receba novos posts sobre {{topic}} da Rediacc. Detalhes em ${WK_SITE_ORIGIN}/blog.`,
    now: `Receba novas publicações sobre {{topic}} da Rediacc. Pormenores em ${WK_SITE_ORIGIN}/blog.`,
    pass: true,
  },
  {
    name: 'the tr Terms 6.4 title, "6.4 Kurumsal" -> "6.4 Enterprise Planı" (same number), passes',
    key: 'terms.enterprise',
    was: '6.4 Kurumsal',
    now: '6.4 Enterprise Planı',
    pass: true,
  },
  {
    name: 'a rewording that keeps an amount, its currency and the name passes',
    key: 'pricing.price',
    was: 'A partir de $29 por mês, faturado pela Rediacc',
    now: 'Desde $29 por mês, faturação pela Rediacc',
    pass: true,
  },
  {
    name: 'a French rewording that names the law RGPD, as French does, passes',
    key: 'legal.law',
    was: 'Traitement selon le RGPD, article 28, pour les clients de Rediacc',
    now: 'Accord selon le RGPD, article 28, pour les clients de Rediacc',
    pass: true,
  },
  {
    name: 'CONTROL: a rewrite that drops the law is RED',
    key: 'legal.law',
    was: 'Traitement selon le RGPD, article 28, pour les clients de Rediacc',
    now: 'Accord selon la loi, article 28, pour les clients de Rediacc',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that renames the {{topic}} placeholder is RED',
    key: 'newsletter.description',
    was: `Receba novos posts sobre {{topic}} da Rediacc. Detalhes em ${WK_SITE_ORIGIN}/blog.`,
    now: `Receba novas publicações sobre {{tema}} da Rediacc. Pormenores em ${WK_SITE_ORIGIN}/blog.`,
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that changes the URL is RED',
    key: 'newsletter.description',
    was: `Receba novos posts sobre {{topic}} da Rediacc. Detalhes em ${WK_SITE_ORIGIN}/blog.`,
    now: 'Receba novas publicações sobre {{topic}} da Rediacc. Pormenores em https://www.rediacc.pt/blog.',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that drops the product name is RED',
    key: 'newsletter.description',
    was: `Receba novos posts sobre {{topic}} da Rediacc. Detalhes em ${WK_SITE_ORIGIN}/blog.`,
    now: `Receba novas publicações sobre {{topic}} da empresa. Pormenores em ${WK_SITE_ORIGIN}/blog.`,
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that adds a product name English does not carry is RED',
    key: 'pricing.multi',
    was: 'Licenças flutuantes multi-máquina',
    now: 'Licenças flutuantes multi-máquina, como na Veeam',
    pass: false,
  },
  {
    name: 'a Japanese rewording that keeps the product name against a particle passes',
    key: 'pricing.price',
    was: '月額$29から、Rediaccが請求します',
    now: '月$29から、Rediaccが請求いたします',
    pass: true,
  },
  {
    name: 'CONTROL: a Japanese rewrite that drops the product name is RED',
    key: 'pricing.price',
    was: '月額$29から、Rediaccが請求します',
    now: '月額$29から、当社が請求します',
    pass: false,
  },
  {
    name: 'CONTROL: a Japanese rewrite that adds a product name against a particle is RED',
    key: 'pricing.multi',
    was: '複数マシンのフローティングライセンス',
    now: 'Veeamの複数マシンのフローティングライセンス',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that changes the currency of an amount is RED',
    key: 'pricing.price',
    was: 'A partir de $29 por mês, faturado pela Rediacc',
    now: 'Desde 29 € por mês, faturação pela Rediacc',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that changes the amount is RED',
    key: 'pricing.price',
    was: 'A partir de $29 por mês, faturado pela Rediacc',
    now: 'Desde $19 por mês, faturação pela Rediacc',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite that changes a code span is RED',
    key: 'docs.command',
    was: 'Execute `rdc repo up` para iniciar o repositório no Docker.',
    now: 'Execute `rdc repo start` para arrancar o repositório no Docker.',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite whose digits are those of English in another order is RED',
    key: 'terms.enterprise',
    was: '6.4 Kurumsal',
    now: '4.6 Enterprise Planı',
    pass: false,
  },
  {
    name: 'CONTROL: a rewrite to an empty value is RED',
    key: 'pricing.multi',
    was: 'Licenças flutuantes multi-máquina',
    now: '',
    pass: false,
  },
];

function factControls(): ControlCase[] {
  return FACT_CONTROLS.map((c) => {
    const r = scanLocale(
      c.loc ?? 'xx',
      { [c.key]: c.was },
      { [c.key]: c.now },
      FACT_EN,
      FACT_EN,
      { [c.key]: FACT_EN_HASH[c.key] },
      FACT_EN_HASH
    );
    const ok = c.pass
      ? r.findings.length === 0 && r.factPreservingRewrites.length === 1
      : r.findings.length === 1 && r.factPreservingRewrites.length === 0;
    return {
      name: c.name,
      ok,
      detail: `findings ${r.findings.length}, fact-preserving ${r.factPreservingRewrites.length}, drift ${JSON.stringify(factDrift(FACT_EN[c.key], c.now, c.loc))}`,
    };
  });
}

function selftest(): number {
  const cases: ControlCase[] = [...factControls()];
  for (const [name, was, now, want] of ADDRESS_CONTROLS) {
    cases.push({ name, ok: isAddressRepair(was, now) === want });
  }
  for (const c of DIACRITIC_CONTROLS) {
    const got = isDiacriticRepair(c.was, c.now);
    cases.push({ name: c.name, ok: got === c.want });
  }
  for (const c of REF_MARKER_CONTROLS) {
    const got = isRefMarkerRepair(c.was, c.now, c.en);
    cases.push({ name: c.name, ok: got === c.want });
  }
  for (const c of SENTINEL_CONTROLS) {
    const got = isSentinelRepair(c.was, c.now, c.en);
    cases.push({ name: c.name, ok: got === c.want });
  }
  for (const c of NUMERIC_PARITY_CONTROLS) {
    const got = isNumericParityRepair(c.was, c.now, c.en);
    cases.push({ name: c.name, ok: got === c.want });
  }
  for (const c of BARE_COUNT_CONTROLS) {
    const got = isBareCountRepair(c.was, c.now, c.en);
    cases.push({ name: c.name, ok: got === c.want });
  }
  for (const c of RESTORE_CONTROLS) {
    const got = isRestoredToEnglish(c.now, c.enBase, c.enNow);
    cases.push({ name: c.name, ok: got === c.want });
  }
  {
    const key = 'pricing.license';
    const vouched = { [key]: EN_HASH[key] };
    const restore = scanLocale(
      'xx',
      { [key]: '1 플로팅 라이선스' },
      { [key]: EN[key] },
      EN,
      EN,
      vouched,
      EN_HASH
    );
    const ok = restore.findings.length === 0 && restore.englishRestores.length === 1;
    cases.push({
      name: 'restore-to-English on a vouched key is exempted by scanLocale',
      ok,
    });
    const near = scanLocale(
      'xx',
      { [key]: '1 플로팅 라이선스' },
      { [key]: '10 Floating license' },
      EN,
      EN,
      vouched,
      EN_HASH
    );
    const red = near.findings.length === 1 && near.englishRestores.length === 0;
    cases.push({
      name: 'CONTROL: a near-English rewrite is still RED through scanLocale',
      ok: red,
    });
  }
  // Through scanLocale too: the exemption must be WIRED, not merely correct in isolation.
  {
    const key = 'pricing.license';
    const wired = scanLocale(
      'xx',
      { [key]: '\u27e60\u27e7 1 플로팅 라이선스' },
      { [key]: 'Rediacc 1 플로팅 라이선스' },
      EN,
      EN,
      { [key]: EN_HASH[key] },
      EN_HASH
    );
    const ok = wired.findings.length === 0 && wired.sentinelRepairs.length === 1;
    cases.push({
      name: 'sentinel repair on a key the base ledger vouches for is exempted by scanLocale',
      ok,
    });
    const rewrite = scanLocale(
      'xx',
      { [key]: '\u27e60\u27e7 1 플로팅 라이선스' },
      { [key]: 'Rediacc 10 플로팅 라이선스' },
      EN,
      EN,
      { [key]: EN_HASH[key] },
      EN_HASH
    );
    const red = rewrite.findings.length === 1 && rewrite.sentinelRepairs.length === 0;
    cases.push({
      name: 'CONTROL: sentinel restored plus a rewrite is still RED through scanLocale',
      ok: red,
    });
  }
  // Numeric parity through scanLocale, on a vouched key: the real et shape exempts, 1 -> 10 stays RED.
  {
    const key = 'pricing.savings';
    const en = { [key]: 'Save 15%' };
    const enHash = flattenAndHash(en);
    const vouched = { [key]: enHash[key] };
    const fix = scanLocale(
      'xx',
      { [key]: 'Säästa 17% - 2 kuud tasuta' },
      { [key]: 'Säästa 15%' },
      en,
      en,
      vouched,
      enHash
    );
    const ok = fix.findings.length === 0 && fix.numericParityRepairs.length === 1;
    cases.push({
      name: 'numeric-parity repair on a vouched key is exempted by scanLocale',
      ok,
    });
    const lic = 'pricing.license';
    const away = scanLocale(
      'xx',
      { [lic]: '1 플로팅 라이선스' },
      { [lic]: '10 플로팅 라이선스' },
      EN,
      EN,
      { [lic]: EN_HASH[lic] },
      EN_HASH
    );
    const red = away.findings.length === 1 && away.numericParityRepairs.length === 0;
    cases.push({
      name: 'CONTROL: "1" -> "10" against English "1" is still RED through scanLocale',
      ok: red,
    });
  }
  // Misplaced English through scanLocale, on a vouched key.
  {
    const key = 'refs.items.3.text';
    const other = 'refs.items.0.text';
    const en = {
      [key]: 'Veeam Virtual Lab creates isolated network environments for testing.',
      [other]: 'IBM Security, Cost of a Data Breach Report 2024, July 2024.',
    };
    const enHash = flattenAndHash(en);
    const vouched = { [key]: enHash[key] };
    const fix = scanLocale(
      'xx',
      { [key]: en[other] },
      { [key]: 'Veeam Virtual Lab erstellt isolierte Netzwerkumgebungen für Tests.' },
      en,
      en,
      vouched,
      enHash
    );
    cases.push({
      name: "a base value that is ANOTHER key's English, replaced on a vouched key, is exempted",
      ok: fix.findings.length === 0 && fix.misplacedEnglishRepairs.length === 1,
    });
    const real = scanLocale(
      'xx',
      { [key]: 'Veeam Virtual Lab erstellt isolierte Netzwerkumgebungen für Tests.' },
      { [key]: 'Veeam Virtual Lab erstellt 25 isolierte Netzwerkumgebungen für Tests.' },
      en,
      en,
      vouched,
      enHash
    );
    cases.push({
      name: 'CONTROL: rewriting a real translation is still RED (not misplaced English)',
      ok: real.findings.length === 1 && real.misplacedEnglishRepairs.length === 0,
    });
    // English at the key states a number the new value drops, so the fact check does not take the edit and only the misplaced-English rule could.
    const shortEn = { [key]: 'Capability 2', [other]: 'Feature' };
    const shortHash = flattenAndHash(shortEn);
    const short = scanLocale(
      'xx',
      { [key]: 'Feature' },
      { [key]: 'Fähigkeit' },
      shortEn,
      shortEn,
      { [key]: shortHash[key] },
      shortHash
    );
    cases.push({
      name: 'CONTROL: a short value that equals some English word is NOT misplaced English',
      ok: short.findings.length === 1 && short.misplacedEnglishRepairs.length === 0,
    });
  }
  for (const p of LEDGER_PROBES) {
    const r = scanLocale('xx', p.was, p.now, EN, EN, p.ledger, EN_HASH);
    const got = r.findings
      .map((f) => f.trim().split(/\s+/)[1])
      .sort((a, b) => Number(a > b) - Number(a < b));
    const ok =
      JSON.stringify(got) ===
      JSON.stringify([...p.want].sort((a, b) => Number(a > b) - Number(a < b)));
    cases.push({
      name: p.name,
      ok,
      detail: `reported ${JSON.stringify(got)}`,
    });
  }
  const failed = runControls(cases);
  if (failed > 0) {
    process.stderr.write(
      `check-locale-only-edits: ${failed} control(s) failed; an exemption (marker, sentinel, restore-to-English, numeric parity, misplaced English, fact check) or the base-ledger rule cannot be trusted\n`
    );
    return 1;
  }
  return 0;
}

function main(argv: string[]): number {
  const args = rangeArgs(argv, selftest);
  if (typeof args === 'number') return args;

  const base = resolveBase(REPO, args.base);
  if (!base) {
    // Fail rather than skip. A diff gate with no baseline measures nothing, and "measured nothing" must never be reported as "found nothing".
    process.stderr.write(
      'check-locale-only-edits: could not resolve a base ref (tried origin/main, HEAD).\n' +
        'Pass one explicitly with --base <ref>. Refusing to run without a baseline.\n'
    );
    return 1;
  }

  const enRel = `${DIR}/en.json`;
  const enNowRaw = fs.readFileSync(path.join(REPO, enRel), 'utf8');
  const enBaseRaw = gitShow(base, enRel);
  if (!enBaseRaw) {
    process.stderr.write(`check-locale-only-edits: cannot read ${enRel} at ${base}\n`);
    return 1;
  }
  const enNow = flatten(JSON.parse(enNowRaw));
  const enBase = flatten(JSON.parse(enBaseRaw));

  // The ledger is read AT THE BASE, not from the working tree: the question is whether the base vouched for a translation, and a resync rewrites the HEAD ledger in the same diff, so the HEAD copy would witness its own edit.
  // The ledger nests under `languages`, alongside a `$meta` block. Reading the top level directly yields undefined for every locale, which silently makes the protected set EMPTY and the gate incapable of firing. That is exactly what happened on the first draft of this file, and only a planted control caught it, so the shape is asserted rather than assumed.
  let ledger: Record<string, Record<string, unknown>> = {};
  const ledgerRaw = gitShow(base, LEDGER_REL);
  if (!ledgerRaw) {
    process.stderr.write(
      `check-locale-only-edits: cannot read the naturalization ledger ${LEDGER_REL} at ${base}.\n` +
        'Refusing to run without it: an absent ledger protects nothing.\n'
    );
    return 1;
  }
  try {
    const raw = JSON.parse(ledgerRaw) as {
      languages?: Record<string, Record<string, unknown>>;
    };
    if (!raw.languages || typeof raw.languages !== 'object') {
      process.stderr.write(
        `check-locale-only-edits: ${LEDGER_REL} at ${base} has no "languages" object.\n` +
          'The ledger shape changed. Refusing to run, because with no protected keys\n' +
          'this gate reports OK on everything, including fabricated values.\n'
      );
      return 1;
    }
    ledger = raw.languages;
  } catch (e) {
    process.stderr.write(
      `check-locale-only-edits: cannot parse the naturalization ledger ${LEDGER_REL} at ${base}: ${
        (e as Error).message
      }\n` + 'Refusing to run without it: an unreadable ledger protects nothing.\n'
    );
    return 1;
  }
  const enBaseHash = flattenAndHash(JSON.parse(enBaseRaw) as Record<string, unknown>);
  let protectedAtBase = 0;
  let staleAtBase = 0;
  for (const entries of Object.values(ledger)) {
    for (const [k, v] of Object.entries(entries ?? {})) {
      if (enBaseHash[k] === undefined) continue; // orphan, as check:ci-i18n-naturalization counts it
      if (v === enBaseHash[k]) protectedAtBase++;
      else staleAtBase++;
    }
  }
  if (protectedAtBase === 0) {
    process.stderr.write(
      `check-locale-only-edits: the ledger at ${base} vouches for ZERO keys against its English.\n` +
        'Refusing to run: with nothing protected this gate passes every rewrite, fabrications included.\n'
    );
    return 1;
  }

  const locales = fs
    .readdirSync(path.join(REPO, DIR))
    .filter((f) => f.endsWith('.json') && !f.startsWith('.') && f !== 'en.json')
    .map((f) => f.replace(/\.json$/, ''));

  const findings: string[] = [];
  const factPreservingRewrites: string[] = [];
  const emDashRepairs: string[] = [];
  const refMarkerRepairs: string[] = [];
  const diacriticRepairs: string[] = [];
  const sentinelRepairs: string[] = [];
  const englishRestores: string[] = [];
  const numericParityRepairs: string[] = [];
  const misplacedEnglishRepairs: string[] = [];
  let checkedKeys = 0;

  for (const loc of locales) {
    const rel = `${DIR}/${loc}.json`;
    const baseRaw = gitShow(base, rel);
    if (!baseRaw) continue; // new locale file: nothing to compare against
    const now = flatten(JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8')));
    const was = flatten(JSON.parse(baseRaw));
    const r = scanLocale(loc, was, now, enBase, enNow, ledger[loc] ?? {}, enBaseHash);
    findings.push(...r.findings);
    factPreservingRewrites.push(...r.factPreservingRewrites);
    emDashRepairs.push(...r.emDashRepairs);
    refMarkerRepairs.push(...r.refMarkerRepairs);
    diacriticRepairs.push(...r.diacriticRepairs);
    sentinelRepairs.push(...r.sentinelRepairs);
    englishRestores.push(...r.englishRestores);
    numericParityRepairs.push(...r.numericParityRepairs);
    misplacedEnglishRepairs.push(...r.misplacedEnglishRepairs);
    checkedKeys += r.checkedKeys;
  }

  if (factPreservingRewrites.length > 0) {
    // Printed: the fact check is the widest exemption here, since any rewording that keeps the compared facts passes, so every use stays countable.
    process.stdout.write(
      `check-locale-only-edits: ${factPreservingRewrites.length} locale value(s) exempted as ` +
        'fact-preserving rewrites\n(the same digits, currency, placeholders, URLs, e-mail addresses, code spans, ' +
        'HTML tags and product names as the English value):\n' +
        `${factPreservingRewrites.join('\n')}\n\n`
    );
  }

  if (refMarkerRepairs.length > 0) {
    // Printed for the same reason the em-dash advisory is: an exemption nobody can see is how an exemption becomes a blind spot.
    process.stdout.write(
      `check-locale-only-edits: ${refMarkerRepairs.length} locale value(s) exempted as ` +
        'reference-marker repairs\n(a locale-only `[n]` that English does not carry was ' +
        'removed, and nothing else changed):\n' +
        `${refMarkerRepairs.join('\n')}\n\n`
    );
  }

  if (diacriticRepairs.length > 0) {
    process.stdout.write(
      `check-locale-only-edits: ${diacriticRepairs.length} locale value(s) exempted as ` +
        'diacritic repairs\n(ASCII transliterations ae/oe/ue/ss restored to ä/ö/ü/ß, and nothing ' +
        'else changed):\n' +
        `${diacriticRepairs.join('\n')}\n\n`
    );
  }

  if (englishRestores.length > 0) {
    // Printed: this is the widest of the exemptions, and a wrongful revert of a good
    // translation to English would pass through it, so every use stays countable.
    process.stdout.write(
      `check-locale-only-edits: ${englishRestores.length} locale value(s) exempted as ` +
        'restored to the exact English value at the same key\n(English unchanged; no byte ' +
        'English does not already carry; confirm each is a title or name meant to stay English):\n' +
        `${englishRestores.join('\n')}\n\n`
    );
  }

  if (numericParityRepairs.length > 0) {
    // Printed: up to three words (spaced, hyphen-joined, or two Han or kana characters each) beside a corrected number move with it, so every use stays countable.
    process.stdout.write(
      `check-locale-only-edits: ${numericParityRepairs.length} locale value(s) exempted as ` +
        'numeric-parity repairs\n(digits moved from a sequence English does not state to the one it ' +
        'does, in one small span; or a bare count cell replaced by the short digit-free word English states):\n' +
        `${numericParityRepairs.join('\n')}\n\n`
    );
  }

  if (misplacedEnglishRepairs.length > 0) {
    process.stdout.write(
      `check-locale-only-edits: ${misplacedEnglishRepairs.length} locale value(s) exempted as ` +
        "misplaced-English repairs\n(the base value was another key's English sentence, not a " +
        'translation of this key):\n' +
        `${misplacedEnglishRepairs.join('\n')}\n\n`
    );
  }
  if (sentinelRepairs.length > 0) {
    // Printed for the same reason as the two advisories around it.
    process.stdout.write(
      `check-locale-only-edits: ${sentinelRepairs.length} locale value(s) exempted as ` +
        'mask-sentinel repairs\n(a leaked `\u27e6n\u27e7` was replaced by a name or removed, ' +
        'and no other byte changed):\n' +
        `${sentinelRepairs.join('\n')}\n\n`
    );
  }

  if (emDashRepairs.length > 0) {
    // Printed, not silent. A widened exemption nobody can see is how an exemption becomes
    // a blind spot; this makes each use of it countable in the log.
    process.stdout.write(
      `check-locale-only-edits: ${emDashRepairs.length} locale value(s) exempted as em-dash repairs\n` +
        `(the dash was present at base and is gone now; check:ci-em-dash-surfaces requires this):\n` +
        `${emDashRepairs.join('\n')}\n\n`
    );
  }

  if (findings.length > 0) {
    process.stderr.write(
      `check-locale-only-edits: ${findings.length} locale value(s) changed while their English did not.\n\n` +
        `${findings.join('\n')}\n\n` +
        'Each of these rewrote an already-naturalized translation with no English change\n' +
        'to justify it, and the rewrite states a fact differently from English (the "facts"\n' +
        'line names which). That is the signature of an over-scoped naturalization run: on\n' +
        '2026-07-28 exactly this rewrote correct Korean pricing facts into invented ones\n' +
        '("1 Floating license" became "10"), and every other i18n gate passed it.\n\n' +
        "A wanted rewording passes on its own when it keeps the English value's digits,\n" +
        'currency, placeholders, URLs, e-mail addresses, code spans, HTML tags and product\n' +
        'names. Make the translation carry those facts as English states them.\n'
    );
    return 1;
  }

  process.stdout.write(
    `check-locale-only-edits: OK - ${checkedKeys} changed locale value(s) vs ${base}, ` +
      'each backed by an English change, a repair or fact-preserving rewrite, or catch-up on a key the base ledger did not vouch for ' +
      `(${protectedAtBase} (locale, key) pairs protected at base, ${staleAtBase} stale there).\n`
  );
  return 0;
}

// Run only as the entry point: scanLocale and isProtectedAtBase are exported, and an
// unguarded call here exited the importing process the moment it loaded this module.
exitWithMainIfEntryPoint(import.meta.filename, main);
