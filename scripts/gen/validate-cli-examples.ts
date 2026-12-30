#!/usr/bin/env npx tsx
/**
 * Validates CLI command examples across the monorepo against the command-tree.json ground truth.
 *
 * Complements packages/www/scripts/validate-docs-cli-usage.js which only covers www docs.
 * This script covers: CLAUDE.md, skill files, CLI help text, i18n locales, Go source, and other docs.
 *
 * Usage: npx tsx scripts/gen/validate-cli-examples.ts
 *
 * ---- gate ----
 * step: CLI examples
 * needs: node, submodules
 * id: check:cli-examples
 * slow: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The positional-detector control runs at import and exits 1 on a failed case, so the gate proves its detector before it validates anything
import '../__tests__/positional-cli-detector.control.ts';
// Same for the corrected-box skip: a superseded plan box is only skipped when the sanctioned sub-line exists
import '../__tests__/corrected-box.control.ts';
// Same for the English noun: `an rdc command` in a comment is prose, not a subcommand called command
import '../__tests__/command-noun.control.ts';
// An option that a text names before rdc has it is excused by an entry with a last day, and only that one
import '../__tests__/pending-cli-options.control.ts';
// Same for the scan scope: tracked files only, and signed plan boxes are records
import '../__tests__/tracked-scope.control.ts';
// Curated contract examples (also parsed and gated by the contract generator;
// validated here too so this script stays the one place that proves every `rdc …` line in the repo against the command tree)
import { COMMAND_EXAMPLES } from '../../packages/cli/src/config/command-docs.ts';
// Reuse the existing validation library from www package
import {
  mergeContinuationLines,
  parseRdcCommand,
  SHELL_FENCE_LANGS,
} from '../../packages/www/scripts/lib/cli-reference-catalog.js';
import { scanShellText, scanSourceOptions, scanSourceText } from '../lib/command-path-checker.ts';
// Shared stale-command-path detector (commands that no longer exist)
import {
  correctedCommands,
  findCorrectedBoxes,
  isPlanRecordFile,
  maskCorrectedBoxes,
  maskPlanBoxes,
} from '../lib/corrected-box.ts';
// Shared positional-syntax detector (zero-positional commands)
import { PENDING_OPTIONS, settlePending } from '../lib/pending-cli-options.ts';
import { scanText as scanPositional } from '../lib/positional-cli-detector.ts';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.ts';
import { trackedGlob } from '../lib/tracked-glob.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

// --------------------------------------------------------------------------- File targets (paths relative to repo root) ---------------------------------------------------------------------------
const TARGET_GLOBS = [
  // Root project docs
  'CLAUDE.md',
  'docs/**/*.{md,mdx}',
  // The tracked agent notes tree follows docs/ here, and this is NOT optional coverage. Plans are written in `rdc` commands, and this gate has already earned its keep on one: PLAN-localize-cheat-sheet-rendering.md cited two invocations that the parser REJECTS, and this scan is what caught them. Moving plans out of docs/ without moving the glob would silence the gate on exactly the
  // file class where it has a proven catch -- a gate that keeps passing because it stopped looking.
  //
  // Yes, this surfaces findings from session notes. That is the point: a plan teaching a command that does not run is how the next session learns it.
  'agent/**/*.{md,mdx}',
  '.claude/skills/rdc/*.md',

  // CLI source (help text strings)
  'packages/cli/src/cli.ts',
  'packages/cli/src/commands/**/*.ts',
  'packages/cli/templates/**/docker-compose.yml',

  // The texts of rdc, which are English only.
  'packages/cli/src/i18n/locales/en/cli.json',
  'private/account/web/src/i18n/locales/en/**/*.json',

  // Surfaces that carried real stale commands with NO gate at all. `.cast` recordings are deliberately absent: validate-tutorial-cast-output.js already gates those, and double-gating one surface with two engines means two suppression records to keep honest.
  'packages/www/src/content/blog/**/*.{md,mdx}',
  'private/account/web/src/data/study-content/**/*.ts',
  // NOT tutorial-storyboard/**: each step carries BOTH `command` (an abbreviated display label, e.g. "rdc machine add") and `commandFull` (the runnable form with its arguments). This extractor reads raw strings and cannot tell the two apart, so it reports the label as missing positional
  // args. The storyboards' real stale commands WERE fixed in this campaign;
  // gating them needs a field-aware extractor that reads only `commandFull`. NOT exam-question-bank.json: its answers discuss commands in prose ("rdc repo delete cryptographically erases the LUKS volume, and ..."), which this extractor reads as a command with 14 positional args. Precision over recall -- a gate that cries wolf gets suppressed, which is the exact failure this
  // campaign removed. Its one real defect is fixed by hand; gating it needs an extractor that distinguishes a command from a sentence.

  // Account submodule
  'private/account/web/src/**/*.tsx',
  'private/account/CLAUDE.md',

  // Renet Go source
  'private/renet/cmd/renet/dev.go',
  'private/renet/cmd/renet/dev_init.go',

  // www: AGENTS.md, marp presentations, Astro components, templates (www docs markdown is covered by validate-docs-cli-usage.js in the www package)
  'packages/www/public/AGENTS.md',
  'packages/www/src/marp/**/*.{md,mdx}',
  'packages/www/src/components/**/*.astro',
  'packages/json/templates/**/*.{md,mdx}',
];

/**
 * Files scanned for STALE COMMAND PATHS (commands that no longer exist).
 *
 * Deliberately wider than TARGET_GLOBS, which only reaches `commands/**` and so
 * never saw the error messages in `services/**` naming `rdc config machine setup`.
 * The other extractors stay on their narrower globs: they run the full option
 * validator, which needs a CLI reference entry, whereas this check only resolves
 * the command path and is safe to point at all source.
 */
const COMMAND_PATH_GLOBS = [
  'packages/cli/src/**/*.ts',
  'packages/shared/src/**/*.ts',
  'private/renet/cmd/**/*.go',
  'private/renet/pkg/**/*.go',
  '*.sh',
  'scripts/**/*.sh',
  '.ci/scripts/**/*.sh',
  // THE PORTED GATES, added 2026-09-08. `.ci/scripts/**/*.sh` was the whole of this scan's `.ci` coverage, and W7 P4 has moved 120 quality gates to `check_*.py` -- 45 of them with no `.sh` twin left. A tool that names its subject by a `.sh` extension stops seeing that subject the moment it is ported, and stops SILENTLY: a matcher that matches nothing reports nothing and still
  // exits 0. `*.sh` at the root stays as it is: that one is `run.sh` and `rdc.sh` by intent, not a family.
  //
  // NO EXTRACTOR CHANGE IS NEEDED and that is deliberate rather than an omission. The router at the scan site picks `scanShellText` for `.sh` and `scanSourceText` otherwise; a Python gate embeds a command in a string literal exactly as the TypeScript sources do, so the source extractor is the right one, and it also brings `scanSourceOptions` -- the flag check `.sh` files
  // deliberately skip. What the two source scanners DID need is in `command-path-checker.ts`: a `#` skip the option scanner was missing, a control-function skip, and a prose-position test.
  //
  // THE COST WAS MEASURED DOWN TO ZERO, not argued away. Driven 2026-09-08 with these two globs in place: 17 errors, then 7 once `COMMAND_PATH_IGNORE` below learned Python's test naming, then 6 once `scanSourceText`'s comment skip learned `#`, then 5 once `scanSourceOptions` learned it too, then 1 once control-function bodies were skipped, then 0 once mid-sentence prose stopped
  // being read as an invocation.
  //
  // WHAT THE WIDENING BUYS TODAY, stated so nobody reads more into it: across the 214 Python files that survive `COMMAND_PATH_IGNORE` the scan finds exactly FOUR `rdc` references and zero defects. The value is prospective and the hazard is the point -- every gate that ports from here on lands inside a scan instead of outside one.
  '.ci/scripts/**/*.py',
  '.ci/rediacc_ci/**/*.py',
];

/** Tests assert on message text, including deliberately-wrong fixtures.
 *
 * PYTHON'S TEST CONVENTION IS HERE TOO, and its absence was the same language gap this
 * repo has now paid for three times in one afternoon: a predicate that enumerated the
 * TypeScript idiom and nothing else. This pattern knew `__tests__`, `.test.ts` and
 * `.spec.ts`; Python names a test `test_*.py` under a `tests/` directory, and the moment
 * the scan reached `.ci/rediacc_ci/**` on 2026-09-08 it reported 17 errors of which 16
 * came from three gate TESTS quoting deliberately-wrong commands -- the exact content
 * this comment already promised to skip. The exclusion was right; it just could not see
 * the files it was written for. */
const COMMAND_PATH_IGNORE =
  /(?:__tests__|\.test\.ts$|\.spec\.ts$|_test\.go$|(?:^|\/)tests?\/|(?:^|\/)test_[^/]*\.py$|_test\.py$)/;

/**
 * Files a scan must NOT read, because their content is EVIDENCE rather than instruction.
 *
 * BLOCKER: a verdict document quotes the broken syntax it is reporting. The P4 gate
 * review's design-tree finding IS the line `rdc ops   up down …` plus an explanation that
 * it parses as `rdc ops up` — so scanning it flags the review for containing the evidence
 * that makes the review true. Its findings are also not ours to edit: it is an independent
 * verdict, and rewriting it to satisfy a validator would destroy the only thing it is for.
 * Any FIX it prompted lands as a later commit, never as an edit to the report.
 */
/**
 * BLOCKER: these three carry KNOWN-BAD CLI syntax as their payload, not as advice.
 * `PLAN-lint-rule-matrix-probe.md` tabulates the fixture that each lint rule must
 * report on — `rdc repo list <name>` and `rdc config current <name>` are there
 * precisely BECAUSE they are positional violations, and the table is what proves
 * those two rules can fire. The two agent-hint plans hold the matcher's sample
 * corpus, where an entry is a verbatim operator sentence ("rdc config remote
 * enable fails with Decryption failed...") that happens to open with a command
 * name. Editing any of them to satisfy this validator would change the fixture or
 * the corpus, i.e. destroy the evidence, exactly as the P4 gate-review entry above
 * describes. Drop an entry if its document stops carrying bad syntax on purpose.
 */
const EXCLUDED_FILES = new Set<string>([
  'docs/design/spec/11-p4-gate-review.md',
  'agent/plans/PLAN-lint-rule-matrix-probe.md',
  'agent/plans/PLAN-agent-hints-implementation.md',
  'agent/plans/PLAN-agent-hints-in-stop-hook.md',
  // The consent texts in every language, written from the website catalogs: a sentence such as "sendet uns rdc von diesem Computer" names no command. check:cli-docs holds the rdc commands of those catalogs to their English.
  'packages/shared/src/legal/consent.generated.ts',
]);

/**
 * BLOCKER: a per-commit review record (`agent/reviews/<branch>/<sha>.md`) is the same
 * class as the P4 gate review: a machine-written verdict that quotes the commit subject
 * and diff it judges, so a subject such as "the token reaches rdc subscription login on
 * stdin" lands in its title verbatim. The record is never edited after it is written, and
 * the commit it quotes cannot be reworded once pushed (amending rewrites published
 * history, and this repo never amends), so scanning it leaves a permanent red on a file
 * nobody may fix.
 */
const EXCLUDED_PREFIXES = ['agent/reviews/'];

function isExcluded(relPath: string): boolean {
  return EXCLUDED_FILES.has(relPath) || EXCLUDED_PREFIXES.some((p) => relPath.startsWith(p));
}

/**
 * Files that legitimately contain AGENTS.md-style copy-paste templates
 * inside ```markdown fences. Shell-fence-only scanning misses these. The
 * scanner enters the markdown fence for files matching these path hints.
 */
const MARKDOWN_FENCE_WHITELIST_PATTERNS = [
  /agents-md-template\.md$/,
  /ai-agents-.*\.md$/,
  /AGENTS\.md$/,
  /CLAUDE\.md$/,
];

// --------------------------------------------------------------------------- Placeholder normalisation ---------------------------------------------------------------------------

/**
 * Replace <placeholder> and {{template}} tokens with concrete dummy values
 * so that parseRdcCommand can properly validate the command structure.
 */
function normalisePlaceholders(text: string): string {
  let result = text;

  // Replace {{template}} vars (i18n interpolation)
  result = result.replace(/\{\{(\w+)\}\}/g, 'PLACEHOLDER');

  // Replace Go fmt verbs
  result = result.replace(/%[sdvfq]/g, 'PLACEHOLDER');

  // Replace <placeholder> tokens with dummy values
  result = result.replace(/<([a-zA-Z][\w-]*)>/g, 'PLACEHOLDER');

  // Remove [optional] tokens (e.g., [repo]) that aren't flags Keep [--flag] and [-f] patterns intact
  result = result.replace(/\[([a-zA-Z][\w-]*)\]/g, '');

  return result;
}

// --------------------------------------------------------------------------- Context-aware skipping ---------------------------------------------------------------------------

/** Lines matching these patterns are intentionally showing wrong syntax. */
const SKIP_CONTEXT_PATTERNS = [
  /instead of/i,
  /\bNOT\b.*\bthis\b/i,
  /\bwrong\b/i,
  /\bdon['']?t use\b/i,
  /\bnever use\b/i,
];

function isSkippableContext(lines: string[], lineIndex: number): boolean {
  for (let i = Math.max(0, lineIndex - 2); i <= lineIndex; i++) {
    const line = lines[i];
    if (SKIP_CONTEXT_PATTERNS.some((pat) => pat.test(line))) {
      return true;
    }
  }
  return false;
}

// --------------------------------------------------------------------------- Error tracking ---------------------------------------------------------------------------

interface Violation {
  file: string;
  line: number;
  command: string;
  reason: string;
  detail: string;
}

function formatParsedError(parsed: ReturnType<typeof parseRdcCommand>): string {
  switch (parsed.reason) {
    case 'unknown-global-option':
      return `Unknown global option: ${parsed.flag}`;
    case 'unknown-command':
      return `Unknown command near: ${parsed.near}`;
    case 'unknown-option':
      return `Unknown option ${parsed.flag} for "rdc ${parsed.commandPath}"`;
    case 'missing-required-args':
      return `Missing required positional args for "rdc ${parsed.commandPath}"`;
    case 'missing-reference-entry':
      return `No CLI reference entry for "rdc ${parsed.commandPath}"`;
    case 'excess-positional-args':
      return `Excess positional arg(s) for "rdc ${parsed.commandPath}" (expected ${parsed.expected}, got ${parsed.actual})`;
    case 'missing-mandatory-option':
      return `Missing mandatory option ${parsed.flag} for "rdc ${parsed.commandPath}"`;
    default:
      return `Invalid command (${parsed.reason})`;
  }
}

// --------------------------------------------------------------------------- Extractors ---------------------------------------------------------------------------

/**
 * Extract rdc commands from markdown shell code fences.
 * Also enters ```markdown fences for AGENTS.md-template files that
 * deliberately nest CLI examples inside a markdown fence for copy-paste.
 */
function extractFromMarkdown(content: string, filePath: string, violations: Violation[]): void {
  const lines = content.split(/\r?\n/);
  let inFence = false;
  const enterMarkdownFences = MARKDOWN_FENCE_WHITELIST_PATTERNS.some((p) => p.test(filePath));

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    if (trimmed.startsWith('```')) {
      if (inFence) {
        inFence = false;
        continue;
      }
      const lang = trimmed.slice(3).trim().toLowerCase();
      const isShell = SHELL_FENCE_LANGS.has(lang);
      const isTemplateFence = enterMarkdownFences && (lang === 'markdown' || lang === '');
      inFence = isShell || isTemplateFence;
      continue;
    }

    if (!inFence) {
      // Even outside fences, we still want to catch positional-syntax violations in prose (e.g., `- \`rdc machine query <machine>\``, `Claude Code runs: rdc machine query prod-1`, table cells).
      checkPositionalSyntax(lines[i], filePath, i + 1, violations, lines);
      continue;
    }
    if (!trimmed || trimmed.startsWith('#')) {
      // Comments inside shell fences should still be checked for positional syntax (they frequently contain example commands).
      checkPositionalSyntax(lines[i], filePath, i + 1, violations, lines);
      continue;
    }

    // Catch wrapped forms inside fences: result=$(rdc ...), `rdc ...`, etc.
    // These line-level checks fire BEFORE the strict parser path below.
    checkPositionalSyntax(lines[i], filePath, i + 1, violations, lines);

    // Strip leading $ prompt
    let command = trimmed;
    if (command.startsWith('$ ')) command = command.slice(2);
    command = normaliseInvocation(command);

    if (!command.startsWith('rdc ') && command !== 'rdc') continue;
    if (isSkippableContext(lines, i)) continue;

    const merged = mergeContinuationLines(lines, i);
    let mergedCommand = merged.command;
    if (mergedCommand.startsWith('$ ')) mergedCommand = mergedCommand.slice(2);
    mergedCommand = normaliseInvocation(mergedCommand);
    i = merged.endIndex;

    validateCommand(mergedCommand, filePath, i + 1, violations);
  }
}

/**
 * Normalise the WRAPPER invocation to the bare binary.
 *
 * ★ CLAUDE.md's own convention MANDATES `./rdc.sh …`, and this scanner's line filter was
 * `startsWith('rdc ')` — so it read the file and walked straight past every line the file
 * is made of. It reported zero because it had looked at nothing.
 *
 * check-cli-docs.ts:624 already carries a comment describing this exact class ("failed
 * startsWith('rdc'), and WAS SILENTLY DISCARDED. The scanner reported zero and had looked
 * at nothing. Half a fix is a fresh blind spot."). Someone diagnosed it, fixed ONE scanner,
 * and never applied it to the sibling. So: both wrappers, one place, both scanners.
 */
const WRAPPER_ONLY_FLAGS = /^\s*--(?:native|dev)\b/;

function normaliseInvocation(command: string): string {
  const m = /^(?:\.\/)?rdc\.sh(?=\s|$)/.exec(command);
  if (!m) return command;
  let rest = command.slice(m[0].length);
  // `./rdc.sh --native` / `--dev` are consumed BY THE WRAPPER and never reach the CLI, so passing them to the parser would invent a new false-positive class while fixing a blind spot. See rdc.sh:82.
  let stripped = true;
  while (stripped) {
    stripped = false;
    const f = WRAPPER_ONLY_FLAGS.exec(rest);
    if (f) {
      rest = rest.slice(f[0].length);
      stripped = true;
    }
  }
  return `rdc${rest}`;
}

/**
 * Scan a single line for positional-syntax violations — handles wrapped
 * forms that `extractFromMarkdown`'s strict line-start filter misses
 * (command substitution, inline prose, markdown list items, table cells).
 */
function checkPositionalSyntax(
  line: string,
  filePath: string,
  lineNumber: number,
  violations: Violation[],
  contextLines: string[]
): void {
  if (!line.includes('rdc ')) return;
  if (isSkippableContext(contextLines, lineNumber - 1)) return;
  const hits = scanPositional(line);
  for (const hit of hits) {
    violations.push({
      file: filePath,
      line: lineNumber,
      command: hit.match,
      reason: 'positional-syntax',
      detail: `Positional syntax for "rdc ${hit.commandPath}" — use named options instead`,
    });
  }
}

/**
 * Extract rdc commands from TypeScript source files (help text strings).
 */
function extractFromTypeScript(content: string, filePath: string, violations: Violation[]): void {
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match patterns like: $ rdc ... in help text strings and JSX display
    const rdcMatches = line.matchAll(/\$\s+(?:\.\/)?rdc(?:\.sh)?\s+[^\n`'"]+/g);
    for (const match of rdcMatches) {
      let command = match[0].replace(/^\$\s+/, '').trim();
      // Strip everything from ${t( onwards (i18n template expressions)
      command = command.replace(/\s*\$\{.*$/, '').trim();
      // Strip trailing template literal/string artifacts
      command = command.replace(/\s*`.*$/, '').trim();
      // Strip HTML/XML tags (Astro, JSX)
      command = command.replace(/<\/?\w[^>]*>.*$/g, '').trim();
      command = normaliseInvocation(command);
      if (!command.startsWith('rdc') || command.length < 5) continue;
      if (isSkippableContext(lines, i)) continue;

      validateCommand(command, filePath, i + 1, violations);
    }
  }
}

/**
 * Known top-level rdc subcommands for filtering real commands from prose.
 */
const KNOWN_SUBCOMMANDS = new Set([
  'agent',
  'auth',
  'audit',
  'bridge',
  'ceph',
  'config',
  'datastore',
  'doctor',
  'machine',
  'mcp',
  'ops',
  'organization',
  'permission',
  'protocol',
  'queue',
  'region',
  'repo',
  'repository',
  'shortcuts',
  'storage',
  'subscription',
  'team',
  'term',
  'update',
  'user',
  'vscode',
  'run',
]);

/** Returns true if the string contains any character with code point above 127. */
function containsNonAscii(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) return true;
  }
  return false;
}

/**
 * Check if a string looks like a real CLI command (not prose that mentions rdc).
 * Commands start with `rdc <known-subcommand>` and don't contain non-Latin prose.
 */
function looksLikeCommand(text: string): boolean {
  const parts = text.trim().split(/\s+/);
  if (parts.length < 2 || parts[0] !== 'rdc') return false;

  // Second token must be a known subcommand
  if (!KNOWN_SUBCOMMANDS.has(parts[1])) return false;

  // Skip if the command text contains non-ASCII characters (translated prose) Allow a few specific Unicode chars that might appear in placeholder names
  const cleaned = text.replace(/<[^>]+>/g, '').replace(/\{\{[^}]+\}\}/g, '');
  if (containsNonAscii(cleaned)) {
    return false;
  }

  return true;
}

/**
 * Extract rdc commands from JSON i18n files.
 *
 * JSON string values may contain command examples in patterns like:
 *   "Run: rdc repo up --name my-app -m server-1"
 *   "Example:\\n  rdc machine query --name server-1"
 *
 * We parse the full JSON, walk all string values, split on \\n boundaries,
 * and validate each line that looks like a CLI command.
 */
function extractFromJSON(content: string, filePath: string, violations: Violation[]): void {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return; // skip unparseable
  }

  // Build a line map so we can report approximate line numbers
  const lines = content.split(/\r?\n/);

  function findLineForKey(keyPath: string[]): number {
    // Simple heuristic: search for the last key in the path
    const lastKey = keyPath[keyPath.length - 1];
    const pattern = `"${lastKey}"`;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(pattern)) return i + 1;
    }
    return 0;
  }

  function walkValue(value: unknown, keyPath: string[]): void {
    if (typeof value === 'string') {
      // After JSON.parse, \\n in JSON becomes \n in JS. Split on actual newlines.
      const segments = value.split('\n');
      for (const segment of segments) {
        let trimmed = segment.trim();
        if (trimmed.startsWith('$ ')) trimmed = trimmed.slice(2).trim();
        if (!trimmed.startsWith('rdc ')) continue;

        // Strip trailing punctuation/formatting
        trimmed = trimmed.replace(/['"}\].,;:!]+$/, '').trim();

        if (!looksLikeCommand(trimmed)) continue;

        const line = findLineForKey(keyPath);
        validateCommand(trimmed, filePath, line, violations);
      }
    } else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        walkValue(value[i], [...keyPath, String(i)]);
      }
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        walkValue(v, [...keyPath, k]);
      }
    }
  }

  walkValue(json, []);
}

/**
 * Extract rdc commands from Go source files (string literals).
 */
function extractFromGo(content: string, filePath: string, violations: Violation[]): void {
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match rdc commands in Go string literals
    const rdcMatches = line.matchAll(/(?:"|`)([^"`]*rdc\s+[^"`]*)/g);
    for (const match of rdcMatches) {
      const fragment = match[1];
      // Split by \n for multi-line Go strings
      const parts = fragment.split('\\n');
      for (const part of parts) {
        let command = part.trim();
        // Strip leading whitespace
        command = command.replace(/^\s+/, '');
        if (!command.startsWith('rdc ')) continue;
        // Strip trailing inline comment
        command = command.replace(/\s{2,}#\s.*$/, '').trim();
        if (!looksLikeCommand(command)) continue;
        if (isSkippableContext(lines, i)) continue;

        validateCommand(command, filePath, i + 1, violations);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateCommand(
  rawCommand: string,
  filePath: string,
  line: number,
  violations: Violation[]
): void {
  const normalised = normalisePlaceholders(rawCommand);

  // Skip pipe chains and redirections (just validate the rdc part)
  const pipeIndex = normalised.indexOf(' | ');
  const command = pipeIndex !== -1 ? normalised.slice(0, pipeIndex).trim() : normalised;

  // Skip if the command has shell variables or other non-parseable tokens
  if (/\$[A-Z_]/.test(command)) return;

  // Skip comma-separated command lists like "rdc repo up, rdc repo down"
  if (/,\s*rdc\s/.test(command)) return;

  // Skip em-dash separated text (prose, not commands)
  if (/\s[\u2014\u2013]\s/.test(command) || /\s--\s[a-z]/.test(command)) return;

  // `rdc run` is a real command, deliberately hidden from help and MCP (it is
  // the Rediaccfile escape hatch for debugging), so it is absent from
  // command-tree.json and cannot be parsed. The skip is justified.
  if (/^rdc\s+run\s/.test(command)) return;

  const parsed = parseRdcCommand(command);
  if (parsed.ok) return;
  if (parsed.reason === 'not-rdc') return;

  // missing-reference-entry is expected for undocumented commands -- skip
  if (parsed.reason === 'missing-reference-entry') return;

  const reason: string | undefined = parsed.reason;
  violations.push({
    file: filePath,
    line,
    command: rawCommand,
    reason: reason ?? 'unknown',
    detail: formatParsedError(parsed),
  });
}

/**
 * Validate the curated COMMAND_EXAMPLES registry (the source of the contract's
 * worked examples and the CLI help "Examples:" blocks) through the same parser
 * as every other example in the repo. The contract generator gates these too;
 * this keeps them covered even when nothing regenerates.
 */
function extractFromCommandDocs(violations: Violation[]): void {
  const relPath = 'packages/cli/src/config/command-docs.ts';
  const content = fs.readFileSync(path.join(ROOT, relPath), 'utf-8');
  const lines = content.split(/\r?\n/);
  const findLine = (command: string): number => {
    const index = lines.findIndex((l) => l.includes(command));
    return index === -1 ? 1 : index + 1;
  };

  for (const examples of Object.values(COMMAND_EXAMPLES)) {
    for (const example of examples) {
      validateCommand(example.command, relPath, findLine(example.command), violations);
    }
  }
}

/**
 * Whole-file positional-syntax scan. Uses the shared detector to catch any
 * `rdc <zero-positional-cmd> <token>` pattern anywhere in the file.
 */
function scanFileForPositional(content: string, filePath: string, violations: Violation[]): void {
  if (!content.includes('rdc ')) return;
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (isSkippableContext(lines, i)) continue;
    const hits = scanPositional(lines[i]);
    for (const hit of hits) {
      violations.push({
        file: filePath,
        line: i + 1,
        command: hit.match,
        reason: 'positional-syntax',
        detail: `Positional syntax for "rdc ${hit.commandPath}" — use named options instead (issue #446)`,
      });
    }
  }
}

/**
 * Scan source and shell for references to commands that no longer exist.
 *
 * Separate from the extractors above because it resolves only the command PATH
 * against command-tree.json — no option or reference-entry validation — which is
 * what lets it run over every source file rather than the curated doc globs.
 */
async function scanForStaleCommandPaths(violations: Violation[]): Promise<void> {
  const unique = [...new Set(trackedGlob(COMMAND_PATH_GLOBS, { root: ROOT, cwd: ROOT }))]
    .filter((f) => !isExcluded(f) && !COMMAND_PATH_IGNORE.test(f))
    .sort((a, b) => Number(a > b) - Number(a < b));

  for (const relPath of unique) {
    const absPath = path.join(ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;
    const content = fs.readFileSync(absPath, 'utf-8');
    if (!content.includes('rdc')) continue;

    const python = relPath.endsWith('.py');
    const hits = relPath.endsWith('.sh')
      ? scanShellText(content)
      : scanSourceText(content, { python });
    for (const hit of hits) {
      violations.push({
        file: relPath,
        line: hit.line,
        command: hit.match,
        reason: 'stale-command-path',
        detail: hit.reason,
      });
    }

    // Options too: a real command named with a flag it does not accept is just as broken as a command that does not exist, and shipped exactly that (`rdc job logs --id <id>` -> "unknown option '--id'").
    if (!relPath.endsWith('.sh')) {
      for (const hit of scanSourceOptions(content, { python })) {
        violations.push({
          file: relPath,
          line: hit.line,
          command: hit.match,
          reason: 'stale-command-option',
          detail: hit.reason,
        });
      }
    }
  }
}

/**
 * Remove duplicate violations (same file + line + reason + command snippet).
 * The whole-file pre-scan overlaps with narrow extractors on clean cases.
 */
function dedupeViolations(violations: Violation[]): void {
  const seen = new Set<string>();
  let writeIdx = 0;
  for (const v of violations) {
    const key = `${v.file}|${v.line}|${v.reason}|${v.command.trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    violations[writeIdx++] = v;
  }
  violations.length = writeIdx;
}

// --------------------------------------------------------------------------- Main ---------------------------------------------------------------------------

const colors = {
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

async function main(): Promise<void> {
  const violations: Violation[] = [];

  // Deduplicate, minus the evidence documents (see EXCLUDED_FILES)
  // Tracked files only: the verdict must not depend on scratch a session left on disk (an untracked note quoting a bad example turned the gate red).
  // A submodule's own index counts, so the portal and renet files the globs name are read too.
  const uniqueFiles = [...new Set(trackedGlob(TARGET_GLOBS, { root: ROOT, cwd: ROOT }))]
    .filter((f) => !isExcluded(f))
    .sort((a, b) => Number(a > b) - Number(a < b));

  // The globs name both submodules. From 2026-12-09 to 2026-12-24 the tracked filter dropped every file of them, and the gate stayed green over texts it never opened.
  for (const sub of ['private/account', 'private/renet']) {
    if (!requireSubmodule(`rdc commands in ${sub}`, [submodulePath(sub, '.git')])) continue;
    if (uniqueFiles.some((f) => f.startsWith(`${sub}/`))) continue;
    console.error(`VACUOUS: the globs name ${sub}, and no file of it is in the scan`);
    process.exit(1);
  }

  console.log(colors.dim(`Scanning ${uniqueFiles.length} files...`));

  for (const relPath of uniqueFiles) {
    const absPath = path.join(ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;

    let content = fs.readFileSync(absPath, 'utf-8');
    const ext = path.extname(relPath);

    // A plan box corrected by a sanctioned `(corrected ASKED:<minute>Z) <form>` sub-line is skipped, and the corrected form is validated in its place.
    // A signed plan box is a record (its text cannot change without changing its signature), so plan boxes are blanked here and only the plan's prose is validated.
    if (isPlanRecordFile(relPath)) content = maskPlanBoxes(content);

    if (ext === '.md') {
      const lines = content.split(/\r?\n/);
      for (const box of findCorrectedBoxes(lines))
        for (const cmd of correctedCommands(box.form)) {
          validateCommand(normaliseInvocation(cmd), relPath, box.correctedLine + 1, violations);
          for (const hit of scanPositional(cmd))
            violations.push({
              file: relPath,
              line: box.correctedLine + 1,
              command: hit.match,
              reason: 'positional-syntax',
              detail: `Positional syntax for "rdc ${hit.commandPath}" — use named options instead`,
            });
        }
      content = maskCorrectedBoxes(content);
    }

    // Whole-file positional-syntax scan. Catches wrapped forms that the narrow per-filetype extractors miss (command substitution, inline prose, markdown list items, table cells, comments).
    scanFileForPositional(content, relPath, violations);

    if (ext === '.md') {
      extractFromMarkdown(content, relPath, violations);
    } else if (ext === '.ts' || ext === '.tsx' || ext === '.astro') {
      extractFromTypeScript(content, relPath, violations);
    } else if (ext === '.json') {
      extractFromJSON(content, relPath, violations);
    } else if (ext === '.go' || ext === '.yml' || ext === '.yaml') {
      extractFromGo(content, relPath, violations);
    }
  }

  // Stale command paths across all source + shell (wider glob, path-only check)
  await scanForStaleCommandPaths(violations);

  // Curated contract examples, through the same parser as everything above
  extractFromCommandDocs(violations);

  // Deduplicate: scanFileForPositional may overlap with narrow extractors
  dedupeViolations(violations);
  // An entry whose file is not here (a checkout without that submodule) is not judged.
  const pending = PENDING_OPTIONS.filter((p) => fs.existsSync(path.join(ROOT, p.file)));
  const settled = settlePending(violations, pending, new Date().toISOString().slice(0, 10));

  // Print results
  console.log(colors.bold('CLI Examples Validation'));
  console.log('='.repeat(60));

  if (settled.length === 0) {
    console.log(colors.green('All CLI command examples are valid.'));
    console.log('='.repeat(60));
    process.exit(0);
  }

  // Group by file
  const byFile = new Map<string, Violation[]>();
  for (const v of settled) {
    if (!byFile.has(v.file)) byFile.set(v.file, []);
    byFile.get(v.file)!.push(v);
  }

  for (const [file, items] of byFile) {
    console.log(colors.red(`\n${file} (${items.length} errors)`));
    console.log(colors.dim('-'.repeat(40)));
    for (const item of items) {
      console.log(colors.red(`  L${item.line}: ${item.detail}`));
      console.log(colors.cyan(`    ${item.command}`));
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(colors.red(`Validation failed (${settled.length} errors)`));
  console.log('='.repeat(60));
  process.exit(1);
}

main();
