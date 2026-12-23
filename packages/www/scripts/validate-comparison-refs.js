#!/usr/bin/env node
/**
 * Page Reference Validation Script
 *
 * Validates the references a solution or persona page keeps in its own catalog subtree. The cells and sources of the
 * comparison tables are not in the catalog: they come from src/data/market, which check:ci-market-facts holds to its
 * rules (every answer has a sentence, every sentence an https address and the day it was read).
 *
 * Rules (always enforced, offline):
 * - invalid-statcallout-ref: a callout's ref must be 0 or a valid 1-based index into references.items
 * - missing-statcallout-ref-url: every item a callout cites must have a url
 *
 * Rules (--online only, slower, for nightly/manual runs):
 * - ref-url-unreachable: the vendor pages of src/data/market must return 2xx/3xx status
 *
 * Usage:
 *   node scripts/validate-comparison-refs.js           # offline checks (CI default)
 *   node scripts/validate-comparison-refs.js --online   # also check URLs are reachable
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const TRANSLATIONS_DIR = path.join(ROOT_DIR, 'src', 'i18n', 'translations');

// Domains with aggressive bot protection that block automated requests. These are verified manually via agent-browser and skipped in --online checks.
const BOT_PROTECTED_DOMAINS = new Set(['www.rubrik.com', 'www.zerto.com']);

const colors = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

/**
 * Text for a human-readable report line, or a placeholder.
 *
 * Deliberately NOT `??`: a reference item with `text: ""`, or an empty page
 * list joined to `''`, means "nothing to show" exactly as an absent one does,
 * and the placeholder has to win in both cases.
 *
 * @param {string | undefined} value
 * @param {string} placeholder
 * @returns {string}
 */
function displayText(value, placeholder) {
  return value === undefined || value === '' ? placeholder : value;
}

function addError(errors, rule, file, line, message, matchedText, suggestion) {
  errors.push({ rule, file, line, message, matchedText, suggestion });
}

// ---------------------------------------------------------------------------
// Offline validation rules
// ---------------------------------------------------------------------------

/**
 * Stat-callout references.
 *
 * WHY THIS EXISTS. `SPProblem.astro` resolves a callout's ref against `references.items` and
 * degrades to unlinked text when it does not resolve, silently: an out-of-range
 * ref costs that callout its citation and no gate, build or test says a word.
 * That matters more now that the Sources disclosure makes citations the primary
 * evidence surface on these pages.
 *
 * `personaPages` is walked too. It has 12 callouts and, today, zero of them
 * carry a `ref` at all, so this contributes an empty backlog rather than
 * findings. It is included because the shape is identical and a future ref
 * added there would otherwise be unwatched. (Note for anyone reading
 * `SPProblem.astro`: its comment asserts personaPages "carries `ref` numbers".
 * That is not true of the catalog as it stands.)
 *
 * `ref: 0` IS VALID AND MEANS "no citation", the sentinel
 * documented at the top of this file.
 */
function validateStatCallouts(translations, errors) {
  const groups = [
    ['solutionPages', translations?.pages?.solutionPages],
    ['personaPages', translations?.pages?.personaPages],
  ];
  for (const [groupName, pages] of groups) {
    if (!pages) continue;
    for (const [pageKey, pageData] of Object.entries(pages)) {
      const callouts = pageData?.problem?.statCallouts;
      if (!Array.isArray(callouts)) continue;
      const refItems = pageData?.references?.items ?? [];
      const file = `${groupName}.${pageKey}`;

      for (let ci = 0; ci < callouts.length; ci++) {
        const callout = callouts[ci];
        if (!callout || typeof callout !== 'object' || !('ref' in callout)) continue;
        const ref = callout.ref;
        const calloutPath = `${file}.problem.statCallouts[${ci}]`;
        const claim = displayText(String(callout.text ?? '').slice(0, 60), '(no text)');

        if (typeof ref !== 'number' || !Number.isInteger(ref) || ref < 0) {
          addError(
            errors,
            'invalid-statcallout-ref',
            calloutPath,
            0,
            `Callout "${claim}" has ref = ${JSON.stringify(ref)}, which is not a whole number >= 0`,
            `ref: ${JSON.stringify(ref)}`,
            'Each ref must be 0 (no citation) or a positive 1-based index into references.items'
          );
          continue;
        }
        if (ref === 0) continue; // the documented "no citation" sentinel

        if (ref > refItems.length) {
          addError(
            errors,
            'invalid-statcallout-ref',
            calloutPath,
            0,
            `Callout "${claim}" has ref = ${ref} but references.items holds ${refItems.length} item(s)`,
            `ref: ${ref}`,
            refItems.length === 0
              ? 'This page has no references.items at all, so no ref can resolve. Add the sources, or set ref to 0.'
              : `Use a ref between 1 and ${refItems.length}, or 0 for no citation`
          );
          continue;
        }
        const item = refItems[ref - 1];
        if (!item?.url || String(item.url).trim() === '') {
          addError(
            errors,
            'missing-statcallout-ref-url',
            calloutPath,
            0,
            `Callout "${claim}" cites references.items[${ref - 1}], which has no url`,
            `ref: ${ref} -> "${displayText(String(item?.text ?? '').slice(0, 60), '(unknown)')}"`,
            'A cited source needs a url, or the marker links the reader to nothing'
          );
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Online validation rules
// ---------------------------------------------------------------------------

async function validateOnline(errors) {
  const market = path.join(ROOT_DIR, 'src', 'data', 'market');
  const referencedUrls = new Set(
    ['sources.ts', 'page-sources.ts', 'page-sources-backup.ts'].flatMap(
      (file) => fs.readFileSync(path.join(market, file), 'utf-8').match(/https:\/\/[^']+/g) ?? []
    )
  );
  if (referencedUrls.size === 0) {
    addError(
      errors,
      'ref-url-unreachable',
      market,
      0,
      'No vendor page found in the shared list',
      '',
      'The list has moved: read its addresses from where they are now'
    );
    return;
  }

  console.log(colors.dim(`  Checking ${referencedUrls.size} unique reference URLs...`));

  const BROWSER_UA =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  async function checkUrl(url) {
    // Skip domains known to use bot protection; verified manually via browser
    try {
      const hostname = new URL(url).hostname;
      if (BOT_PROTECTED_DOMAINS.has(hostname)) {
        return { url, status: 200, ok: true, skipped: true };
      }
    } catch {
      /* invalid URL will fail below */
    }

    const makeRequest = async (method) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await fetch(url, {
          method,
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'text/html,application/xhtml+xml,*/*',
          },
        });
        clearTimeout(timer);
        return resp;
      } catch (err) {
        clearTimeout(timer);
        throw err;
      }
    };

    try {
      let resp = await makeRequest('HEAD');
      // Retry with GET if HEAD is blocked (405, 403)
      if (resp.status === 405 || resp.status === 403) {
        resp = await makeRequest('GET');
      }
      return { url, status: resp.status, ok: resp.ok };
    } catch (err) {
      return { url, status: 0, ok: false, error: err.message };
    }
  }

  const results = [];
  const concurrency = 5;
  const urlArray = [...referencedUrls];

  for (let i = 0; i < urlArray.length; i += concurrency) {
    const batch = urlArray.slice(i, i + concurrency);
    results.push(...(await Promise.all(batch.map(checkUrl))));
  }

  const skipped = results.filter((r) => r.skipped);
  if (skipped.length > 0) {
    console.log(colors.dim(`  Skipped ${skipped.length} bot-protected URLs (verified manually)`));
  }

  for (const result of results) {
    if (!result.ok) {
      const statusMsg = result.error ? `Network error: ${result.error}` : `HTTP ${result.status}`;
      addError(
        errors,
        'ref-url-unreachable',
        'src/data/market',
        0,
        statusMsg,
        result.url,
        'Ensure URL is publicly accessible or update reference'
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Output helpers (same pattern as validate-content-accuracy.js)
// ---------------------------------------------------------------------------

function groupByRule(errors) {
  const grouped = new Map();
  for (const error of errors) {
    if (!grouped.has(error.rule)) grouped.set(error.rule, []);
    grouped.get(error.rule).push(error);
  }
  return grouped;
}

function printSummary(errors, warnings) {
  console.log(colors.bold('Page Reference Validation'));
  console.log('='.repeat(60));

  if (errors.length === 0 && warnings.length === 0) {
    console.log(colors.green('✓ All reference checks passed.'));
    console.log('='.repeat(60));
    return 0;
  }

  if (errors.length > 0) {
    const grouped = groupByRule(errors);
    for (const [rule, items] of grouped.entries()) {
      console.log(colors.red(`\n[${rule}] (${items.length} errors)`));
      console.log(colors.dim('-'.repeat(40)));
      for (const item of items) {
        console.log(colors.red(`  ✗ ${item.file}`));
        console.log(colors.dim(`    ${item.message}`));
        console.log(colors.cyan(`    → ${item.matchedText}`));
        if (item.suggestion) console.log(colors.cyan(`    → ${item.suggestion}`));
      }
    }
  }

  if (warnings.length > 0) {
    const grouped = groupByRule(warnings);
    for (const [rule, items] of grouped.entries()) {
      console.log(colors.yellow(`\n[${rule}] (${items.length} warnings)`));
      console.log(colors.dim('-'.repeat(40)));
      for (const item of items) {
        console.log(colors.yellow(`  ⚠ ${item.file}`));
        console.log(colors.dim(`    ${item.message}`));
        console.log(colors.cyan(`    → ${item.matchedText}`));
        if (item.suggestion) console.log(colors.cyan(`    → ${item.suggestion}`));
      }
    }
  }

  console.log('\n' + '='.repeat(60));
  const parts = [];
  if (errors.length > 0) parts.push(colors.red(`${errors.length} errors`));
  if (warnings.length > 0) parts.push(colors.yellow(`${warnings.length} warnings`));
  console.log(`SUMMARY: ${parts.join(', ')}`);
  console.log('='.repeat(60));
  return errors.length > 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const online = args.includes('--online');
  const help = args.includes('--help') || args.includes('-h');

  if (help) {
    console.log(`
Usage: node scripts/validate-comparison-refs.js [options]

Options:
  --online    Also check that reference URLs are reachable (slower)
  --help, -h  Show this help message

Rules (always enforced, offline):
  invalid-statcallout-ref      Every ref must be 0 or a valid 1-based index into references.items
  missing-statcallout-ref-url  Every item a callout cites must have a url

Rules (--online only):
  ref-url-unreachable      Vendor pages of src/data/market must return 2xx/3xx HTTP status
`);
    process.exit(0);
  }

  const jsonPath = path.join(TRANSLATIONS_DIR, 'en.json');
  if (!fs.existsSync(jsonPath)) {
    console.log(colors.red('en.json not found'));
    process.exit(1);
  }

  const translations = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

  console.log(colors.dim(`Scanning references in ${jsonPath}...`));

  const errors = [];
  const warnings = [];

  // Offline checks
  validateStatCallouts(translations, errors);

  // Online checks
  if (online) {
    console.log(colors.dim('Online mode: checking reference URLs...'));
    await validateOnline(errors);
  }

  process.exit(printSummary(errors, warnings));
}

main().catch((/** @type {unknown} */ err) => {
  console.error(err);
  process.exit(1);
});
