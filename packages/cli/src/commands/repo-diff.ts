import { DEFAULTS } from '@rediacc/shared/config';
import chalk from 'chalk';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { ensureRepositoryNetworkId } from '../services/config/network-id-discovery.js';
import { writeNames } from '../services/core/names-on-stdout.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { optStr } from '../services/jobs/steps-support.js';
import type { OutputFormat } from '../types/index.js';
import { oneOf, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';

interface DiffEntry {
  status: 'A' | 'M' | 'D' | 'R';
  path: string;
  old_path?: string;
  type: string;
  old_size?: number;
  size: number;
  bytes_changed?: number;
  blocks_changed?: number;
  inode?: number;
  content_changed: boolean;
  mode_changed?: boolean;
  uid_changed?: boolean;
  gid_changed?: boolean;
  old_mode?: string;
  new_mode?: string;
}

interface DiffResult {
  base: string;
  target: string;
  entries: DiffEntry[];
  added: number;
  modified: number;
  deleted: number;
  renamed: number;
  strategy: string;
  fast: boolean;
  degraded: boolean;
  block_size: number;
  total_bytes_changed: number;
}

interface ContentDiffResult {
  base: string;
  target: string;
  path: string;
  binary: boolean;
  truncated: boolean;
  old_size: number;
  new_size: number;
  unified?: string;
  identical: boolean;
  redacted?: boolean;
}

interface DiffOptions {
  base?: string;
  nameOnly?: boolean;
  stat?: boolean;
  content?: string | boolean;
  fast?: boolean;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

function tryParse<T>(s: string): T | undefined {
  try {
    return JSON.parse(s) as T;
  } catch {
    return undefined;
  }
}

/** Accumulate a renet command's indented JSON from captured stdout, skipping
 * interleaved bridge log lines (mirrors repo-backup-list's extractor). */
function extractJson<T>(stdout: string): T | undefined {
  let buf = '';
  for (const rawLine of stdout.trim().split('\n')) {
    const line = rawLine.replace(/^\[[^\]]+\]\s?/, '');
    if (buf) {
      buf += `\n${line}`;
    } else {
      const brace = line.indexOf('{');
      if (brace < 0) continue;
      buf = line.slice(brace);
    }
    const parsed = tryParse<T>(buf);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

function statusColor(status: DiffEntry['status'], text: string): string {
  switch (status) {
    case 'A':
      return chalk.green(text);
    case 'M':
      return chalk.yellow(text);
    case 'D':
      return chalk.red(text);
    case 'R':
      return chalk.cyan(text);
    default:
      return text;
  }
}

function humanBytes(n: number): string {
  const sign = n < 0 ? '-' : '+';
  let v = Math.abs(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${sign}${i === 0 ? v : v.toFixed(1)} ${units[i]}`;
}

function summaryLine(d: DiffResult): string {
  const total = d.added + d.modified + d.deleted + d.renamed;
  const noun = total === 1 ? 'file' : 'files';
  const base = `${total} ${noun} changed: ${d.added} added, ${d.modified} modified, ${d.deleted} deleted, ${d.renamed} renamed`;
  return d.degraded ? `${base} (degraded: full-hash fallback)` : base;
}

function renderNameStatus(d: DiffResult): void {
  for (const e of d.entries) {
    if (e.status === 'R') {
      writeNames(`${statusColor('R', 'R ')} ${e.old_path} -> ${e.path}\n`);
    } else {
      writeNames(`${statusColor(e.status, `${e.status} `)} ${e.path}\n`);
    }
  }
  // Summary on stderr so stdout stays a clean A/M/D/R stream.
  outputService.info(d.entries.length === 0 ? 'No differences.' : summaryLine(d));
}

function renderNameOnly(d: DiffResult): void {
  for (const e of d.entries) {
    writeNames(`${e.path}\n`);
  }
}

function statDetail(e: DiffEntry): string {
  switch (e.status) {
    case 'A':
      return `${chalk.green('new')}  ${humanBytes(e.size)}`;
    case 'D':
      return `${chalk.red('gone')} ${humanBytes(-(e.old_size ?? 0))}`;
    case 'R':
      return `${chalk.cyan('renamed')} from ${e.old_path}`;
    default: {
      const blocks = e.blocks_changed ?? 0;
      return `${blocks} block${blocks === 1 ? '' : 's'}  ${humanBytes(e.size - (e.old_size ?? 0))}`;
    }
  }
}

function renderStat(d: DiffResult): void {
  const width = d.entries.reduce((m, e) => Math.max(m, e.path.length), 0);
  for (const e of d.entries) {
    writeNames(`${statusColor(e.status, e.status)}  ${e.path.padEnd(width)}  ${statDetail(e)}\n`);
  }
  const blocks = Math.ceil(d.total_bytes_changed / (d.block_size || 4096));
  writeNames(
    `\n${summaryLine(d)}; ${humanBytes(d.total_bytes_changed).replace('+', '')} across ${blocks} blocks\n`
  );
}

function colorizeDiffLine(line: string): string {
  if (line.startsWith('+++') || line.startsWith('---')) return chalk.bold(line);
  if (line.startsWith('@@')) return chalk.cyan(line);
  if (line.startsWith('+')) return chalk.green(line);
  if (line.startsWith('-')) return chalk.red(line);
  return line;
}

export function renderContent(c: ContentDiffResult): void {
  if (c.redacted) {
    const p = c.path.replace(/^\//, '');
    writeNames(`Redacted secret file a/${p} and b/${p} differ\n`);
    return;
  }
  if (c.binary) {
    const p = c.path.replace(/^\//, '');
    writeNames(`Binary files a/${p} and b/${p} differ\n`);
    return;
  }
  if (c.identical) {
    outputService.info(`${c.path}: identical`);
    return;
  }
  for (const line of (c.unified ?? '').split('\n')) {
    writeNames(`${colorizeDiffLine(line)}\n`);
  }
  if (c.truncated) {
    outputService.warn(t('commands.repo.diff.truncated'));
  }
}

/** Resolve the (base, target) GUID pair. The positional ref is the target
 * (new side); --base is the old side, defaulting to the ref's parent. */
async function resolveBaseTarget(
  name: string,
  baseOpt: string | undefined
): Promise<{ baseGuid: string; targetGuid: string }> {
  const targetCfg = await configService.getRepository(name);
  if (!targetCfg) throw new ValidationError(t('commands.repo.diff.notFound', { name }));

  if (baseOpt) {
    const baseCfg = await configService.getRepository(baseOpt);
    if (!baseCfg) throw new ValidationError(t('commands.repo.diff.notFound', { name: baseOpt }));
    return { baseGuid: baseCfg.repositoryGuid, targetGuid: targetCfg.repositoryGuid };
  }

  if (!targetCfg.parentGuid) {
    throw new ValidationError(t('commands.repo.diff.notAFork', { name }));
  }
  const guidMap = await configService.getRepositoryGuidMap();
  if (!guidMap[targetCfg.parentGuid]) {
    throw new ValidationError(t('commands.repo.diff.parentMissing', { name }));
  }
  return { baseGuid: targetCfg.parentGuid, targetGuid: targetCfg.repositoryGuid };
}

type DiffMode =
  { kind: 'content'; path: string } | { kind: 'render'; render: (d: DiffResult) => void };

function pickRenderer(options: DiffOptions, format: OutputFormat): (d: DiffResult) => void {
  if (format !== 'table') return (d) => outputService.print(d, format);
  if (options.nameOnly) return renderNameOnly;
  if (options.stat) return renderStat;
  return renderNameStatus;
}

/** Pick the single output mode, enforcing mutual exclusivity. */
function selectMode(options: DiffOptions, format: OutputFormat): DiffMode {
  const contentMode = options.content !== undefined;
  const formats = [options.nameOnly, options.stat, contentMode].filter(Boolean).length;
  if (formats > 1) {
    throw new ValidationError(t('commands.repo.diff.conflictingFormat'));
  }
  if (contentMode) {
    if (typeof options.content !== 'string') {
      throw new ValidationError(t('commands.repo.diff.contentNeedsPath'));
    }
    return { kind: 'content', path: options.content };
  }
  return { kind: 'render', render: pickRenderer(options, format) };
}

async function runDiff(ref: string, options: DiffOptions): Promise<void> {
  // Structured output rides the global -o format (the per-command --json flag is retired).
  const format = getOutputFormat();
  const mode = selectMode(options, format);
  const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref, { readOnly: true });
  const { baseGuid, targetGuid } = await resolveBaseTarget(repoKey, options.base);
  if (baseGuid === targetGuid) {
    throw new ValidationError(t('commands.repo.diff.sameRepo'));
  }
  await ensureRepositoryNetworkId(repoKey);

  const params: Record<string, unknown> = { base: baseGuid, target: targetGuid };
  if (options.fast) params.fast = true;
  if (mode.kind === 'content') params.content = mode.path;

  outputService.info(
    t('commands.repo.diff.starting', {
      base: baseGuid,
      target: targetGuid,
      machine: machineName,
    })
  );

  // The render is the job's step, so a ticket handed back early prints nothing half-done.
  const outcome = await runCommandJob(
    'repo diff',
    {
      functionName: 'repository_diff',
      machineName,
      ...(kubeCluster !== undefined && { kubeCluster }),
      // #74: both sides of the diff are GUIDs inside this family, so the family's recorded placement is the datastore renet must read them from.
      datastore: await recordedDatastoreMount(repoKey),
      params: { repository: repoKey, ...params },
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
      captureOutput: true,
    },
    [planStep('renderRepoDiff', { mode: modeName(options), format, path: modePath(mode) })]
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return;
  }
  if (!outcome.result.success) {
    // renderLocalExecutionFailure sets renet's own exit code (1 when it reported none).
    renderLocalExecutionFailure(
      outcome.result,
      outcome.result.error ?? t('commands.repo.diff.failed')
    );
  }
}

/** The output form the render step reproduces from its params. */
function modeName(options: DiffOptions): string {
  if (options.content !== undefined) return 'content';
  if (options.nameOnly) return 'name-only';
  if (options.stat) return 'stat';
  return 'name-status';
}

const DEFAULT_DIFF_MODE = 'name-status';

function modePath(mode: DiffMode): string {
  return mode.kind === 'content' ? mode.path : '';
}

bindStepHandler('renderRepoDiff', ({ output, params }) => {
  const name = optStr(params, 'mode') ?? DEFAULT_DIFF_MODE;
  const format = (optStr(params, 'format') ?? DEFAULTS.CONTEXT.OUTPUT_FORMAT) as OutputFormat;
  const path = optStr(params, 'path');
  const mode: DiffMode =
    name === 'content' && path !== undefined
      ? { kind: 'content', path }
      : {
          kind: 'render',
          render: pickRenderer({ nameOnly: name === 'name-only', stat: name === 'stat' }, format),
        };
  renderResult(mode, output ?? '', format);
  return Promise.resolve();
});

/** Parse the renet JSON payload and render it per the selected mode. */
function renderResult(mode: DiffMode, stdout: string, format: OutputFormat): void {
  if (mode.kind === 'content') {
    const c = extractJson<ContentDiffResult>(stdout);
    if (!c) throw new Error(t('commands.repo.diff.failed'));
    if (format === 'table') renderContent(c);
    else outputService.print(c, format);
    return;
  }
  const d = extractJson<DiffResult>(stdout);
  if (!d) throw new Error(t('commands.repo.diff.failed'));
  mode.render(d);
}

/**
 * repo diff, git-style file-level diff between two copy-on-write forks.
 * Stdout carries the diff data; progress/diagnostics go to stderr so
 * `rdc repo diff … --json | jq` and `… --name-only | xargs` stay clean.
 */
export function registerRepoDiffCommand(repo: Command): void {
  repo
    .command('diff')
    .summary(t('commands.repo.diff.descriptionShort'))
    .description(t('commands.repo.diff.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('--base <ref>', t('commands.repo.diff.baseOption'))
    .option('--name-only', t('commands.repo.diff.nameOnlyOption'))
    .option('--stat', t('commands.repo.diff.statOption'))
    .option('--content [path]', t('commands.repo.diff.contentOption'))
    .option('--fast', t('commands.repo.diff.fastOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action(async (ref: string, options: DiffOptions) => {
      try {
        await runDiff(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(repo, 'diff', [oneOf(['name-only', 'stat', 'content'])]);
}
