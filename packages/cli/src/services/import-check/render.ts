/** The report for people. Names, sizes and paths come from the source, so control characters are removed first. */

import { t } from '../../i18n/index.js';
import { outputService } from '../core/output.js';
import type { AppReport, ImportReport } from './types.js';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export function humanSize(bytes: number | null): string {
  if (bytes === null) return t('commands.repo.importCheck.label.unknown');
  if (bytes >= GIB) return `${(bytes / GIB).toFixed(1)} GiB`;
  return bytes < MIB ? '< 1 MiB' : `${Math.round(bytes / MIB)} MiB`;
}

/** Text from the source keeps its line breaks and loses every other control character. */
const clean = (text: string): string =>
  text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');

const say = (text: string): void => outputService.report(clean(text));

const label = (key: string, params?: Record<string, string | number>): string =>
  t(`commands.repo.importCheck.label.${key}`, params);

function block(text: string): void {
  for (const line of clean(text).trimEnd().split('\n')) outputService.print(`      ${line}`);
}

/** Printed where a fact could not be read. */
const UNKNOWN_MARK = '?';

/** A missing fact is null or empty, depending on where it was read. */
const known = (value: string | null): string =>
  value === null || value === '' ? UNKNOWN_MARK : value;

function facts(app: AppReport): void {
  for (const image of app.images) {
    say(
      `  ${label('image')}: ${image.ref} (${known(image.architecture)}, ${humanSize(image.sizeBytes)})`
    );
  }
  for (const item of app.data) {
    const target = item.target === null ? '' : ` -> ${item.target}`;
    say(`  ${label('data')}: ${item.source}${target} (${humanSize(item.sizeBytes)})`);
  }
  for (const db of app.databases) {
    say(`  ${label(db.running ? 'databaseRunning' : 'database')}: ${db.engine} (${db.service})`);
  }
  if (app.ports.length > 0) {
    const ports = new Set(app.ports.map((p) => `${p.hostPort}:${p.containerPort}/${p.protocol}`));
    say(`  ${label('ports')}: ${[...ports].join(', ')}`);
  }
  if (app.secretNames.length > 0) say(`  ${label('secrets')}: ${app.secretNames.join(', ')}`);
}

function plan(app: AppReport): void {
  if (!app.plan) return;
  const { plan: p } = app;
  say(`  ${label(p.sizeComplete ? 'size' : 'sizeAtLeast')}: ${p.size}`);
  say(`  ${label('rediaccfile')}:`);
  block(p.rediaccfile);
  if (p.compose !== null) {
    say(`  ${label('compose')}:`);
    block(p.compose);
  }
  say(`  ${label('steps')}:`);
  p.steps.forEach((s, i) => {
    const marks = [
      ...(s.changesSource ? [label('changesSource')] : []),
      ...(s.agentOptIn ? [label('agentOptIn')] : []),
    ];
    say(`   ${i + 1}. ${s.message}${marks.length > 0 ? ` [${marks.join('; ')}]` : ''}`);
    if (s.command !== null) block(s.command);
  });
}

const verdictLine = (app: AppReport): string =>
  `${app.name}: ${t(`commands.repo.importCheck.verdict.${app.verdict}`)}`;

function renderApp(app: AppReport): void {
  outputService.print('');
  outputService.report(outputService.bold(clean(verdictLine(app))));
  for (const r of app.reasons.slice(1)) say(`  ${r.message}`);
  if (app.verdict === 'cannot-move') {
    for (const refusal of app.acceptance.afterChanges) say(`  - ${refusal}`);
  }
  facts(app);
  if (app.changes.length > 0) {
    say(`  ${label('changes')}:`);
    for (const c of app.changes)
      say(`  - ${c.service === null ? '' : `${c.service}: `}${c.message}`);
  }
  plan(app);
}

function list(title: string, items: string[]): void {
  if (items.length === 0) return;
  outputService.print('');
  say(`${label(title)}:`);
  for (const item of items) say(`  - ${item}`);
}

export function renderReport(report: ImportReport): void {
  const { source, apps, listeners, notSeen, checklist } = report;
  const os = source.distribution === '' ? source.os : source.distribution;
  const system = [os, source.architecture].filter((s) => s !== '').join(', ');
  say(`${label('source')}: ${source.name}${system === '' ? '' : ` (${system})`}`);
  if (apps.length === 0) say(label('noApps'));
  // The answer first, one line per app; the details follow in the same order.
  list(
    'apps',
    apps.map((app) => [verdictLine(app), app.reasons[0]?.message ?? ''].join('. '))
  );
  for (const app of apps) renderApp(app);
  list(
    'listeners',
    listeners.map((l) => `${l.port} (${l.process ?? label('unknown')})`)
  );
  list(
    'notSeen',
    notSeen.map((n) => n.message)
  );
  list(
    'checklist',
    checklist.map((n) => n.message)
  );
}
