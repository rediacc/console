/**
 * `rdc blueprint list|show|install|publish`: tested app packages (agent/plans/PLAN-chat-app-installs.md).
 *
 * What these commands print is read by a model in the chat, so it is fixed sentences, names and codes. A secret answer comes from a hidden prompt of a terminal, or from a sealed request a person has approved, and goes to the installer without passing an option, a log or an output.
 */

import type { BlueprintAsk, BlueprintShowView } from '@rediacc/shared/blueprint';
import type { ExposureState } from '@rediacc/shared/exposure';
import { type Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { appForAi } from '../services/ai/app-view.js';
import { listApps, offeredApp, showApp } from '../services/blueprint/catalogue.js';
import { installBlueprint } from '../services/blueprint/install.js';
import { plainAnswers } from '../services/blueprint/install-plan.js';
import { BlueprintRefusal, NOT_PUBLIC, say } from '../services/blueprint/install-texts.js';
import type { InstallResult } from '../services/blueprint/install-types.js';
import { publishBlueprint } from '../services/blueprint/publish.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { getOutputFormat, handleError } from '../utils/errors.js';
import { askPassword } from '../utils/prompt.js';

interface InstallOptions {
  machine: string;
  repo: string;
  size?: string;
  answer?: string[];
  reach?: ExposureState;
}

/** The words of `--reach`, from open to closed. */
const REACHES = [
  'public',
  'login',
  'private',
  'closed',
] as const satisfies readonly ExposureState[];

/** `id=value` pairs. A refusal never repeats what was typed, since it can be a value in the wrong place. */
function answersOf(pairs: readonly string[]): Record<string, string> {
  const answers = new Map<string, string>();
  for (const pair of pairs) {
    const split = pair.indexOf('=');
    if (split < 1) throw new BlueprintRefusal('ANSWER_FORM', say('refused.ANSWER_FORM'));
    const id = pair.slice(0, split);
    if (answers.has(id)) {
      const isName = /^[a-z][a-z0-9_]{0,29}$/.test(id);
      throw new BlueprintRefusal(
        'ANSWER_TWICE',
        say('refused.ANSWER_TWICE', { id: isName ? id : '?' })
      );
    }
    answers.set(id, pair.slice(split + 1));
  }
  return Object.fromEntries(answers);
}

const refuseSecret = (
  code: 'SECRET_PROOF' | 'SECRET_TERMINAL',
  { id, label }: BlueprintAsk
): never => {
  throw new BlueprintRefusal(code, say(`refused.${code}`, { id, label }), {
    data: { question: id },
  });
};

/** The answers to hidden questions. A served request has nobody at a terminal, so its form has to bring them. */
async function secretsOf(asks: readonly BlueprintAsk[]): Promise<Record<string, string>> {
  const hidden = asks.filter((ask) => ask.secret);
  if (hidden.length === 0) return {};
  const request = currentRequestContext();
  if (request) {
    const { proof } = request;
    const secrets = proof?.sealed && proof.approved ? (proof.secrets ?? {}) : {};
    const open = hidden.find((ask) => !Object.hasOwn(secrets, ask.id));
    if (open) refuseSecret('SECRET_PROOF', open);
    return { ...secrets };
  }
  if (process.stdin.isTTY !== true) refuseSecret('SECRET_TERMINAL', hidden[0]);
  const secrets: Record<string, string> = {};
  for (const ask of hidden) secrets[ask.id] = await askPassword(ask.label);
  return secrets;
}

function printList(): void {
  const rows = listApps();
  const format = getOutputFormat();
  if (isMachineReadable(format)) {
    outputService.print(rows, format);
    return;
  }
  if (rows.length === 0) outputService.report(say('list.empty'));
  for (const { name, does, needs } of rows) {
    const need = say('show.needs', { memory: needs.memoryGb, disk: needs.diskGb });
    outputService.report(`${name}: ${does}. ${need}.`);
  }
}

function askLine({ id, label, choices, default: preset, secret }: BlueprintAsk): string {
  const notes = [
    ...(choices ? [say('show.choices', { choices: choices.join(', ') })] : []),
    ...(preset === undefined ? [] : [say('show.default', { value: preset })]),
    ...(secret ? [say('show.secret')] : []),
  ];
  const note = notes.length > 0 ? `, ${notes.join(', ')}` : '';
  return `  ${say('show.ask', { id, label })}${note}`;
}

/** What to ask, the one command, how long it takes, and what comes after. */
function showLines(view: BlueprintShowView): string[] {
  const { name, does, needs, asks, app, takesMinutes, notOffered } = view;
  const about = [
    `${name}: ${does}.`,
    `${say('show.needs', { memory: needs.memoryGb, disk: needs.diskGb })}.`,
    ...(needs.domain === 'none' ? [] : [say(`show.domain.${needs.domain}`)]),
  ];
  if (notOffered) {
    return [...about, say('refused.NOT_OFFERED', { app: name, reason: notOffered })];
  }
  const command = `rdc blueprint install ${app} --machine <machine> --repo <name>`;
  return [
    ...about,
    ...(asks.length > 0 ? [say('show.asks'), ...asks.map(askLine)] : []),
    say('show.install', { command }),
    ...(takesMinutes ? [say('show.minutes', { minutes: takesMinutes })] : []),
    say('show.after'),
  ];
}

function printShow(word: string): void {
  const view = showApp(word);
  const format = getOutputFormat();
  if (isAiAsking()) outputService.print(appForAi(view), format);
  else if (isMachineReadable(format)) outputService.print(view, format);
  else for (const line of showLines(view)) outputService.report(line);
}

function printInstalled(result: InstallResult): void {
  const format = getOutputFormat();
  if (isMachineReadable(format)) {
    outputService.print(result, format);
    return;
  }
  const { app, repository, firstAdmin, next, reach, running, unownedUnits } = result;
  if (running) {
    outputService.report(say('done.running', { app, repo: repository }));
    outputService.report(say('done.follow', { command: running.command }));
  } else {
    outputService.success(say('done.ready', { app, repo: repository }));
    outputService.report(say('done.noBackup'));
  }
  if (firstAdmin) {
    const { user, file, line, command } = firstAdmin;
    outputService.report(say('done.admin', { user, file, line }));
    outputService.report(say('done.password', { command }));
  }
  if (next) outputService.report(say('done.publish', { command: next }));
  else if (reach && reach !== 'public') outputService.report(say(NOT_PUBLIC[reach]));
  if (unownedUnits) outputService.report(say('done.unowned', { count: unownedUnits }));
}

async function runInstall(word: string, options: InstallOptions): Promise<void> {
  const app = offeredApp(word);
  const { asks } = app.blueprint;
  // Checked before anybody types a secret.
  const answers = plainAnswers(asks, answersOf(options.answer ?? []));
  const secrets = await secretsOf(asks);
  const result = await installBlueprint(app, {
    machine: options.machine,
    repo: options.repo,
    ...(options.size === undefined ? {} : { size: options.size }),
    answers,
    secrets,
    ...(options.reach === undefined ? {} : { reach: options.reach }),
    ...(currentRequestContext()
      ? {}
      : { onStep: (step) => outputService.info(say(`step.${step}`)) }),
  });
  printInstalled(result);
}

async function runPublish(repository: string): Promise<void> {
  const isByPerson = currentRequestContext() === undefined && !isAiAsking();
  const result = await publishBlueprint(repository, isByPerson);
  const format = getOutputFormat();
  if (isMachineReadable(format)) {
    outputService.print(result, format);
    return;
  }
  const { address, browserMayWarn, leadsElsewhere, certificateEnds } = result;
  outputService.success(address ? say('done.public', { address }) : say('done.publicPorts'));
  if (browserMayWarn) outputService.report(say('done.browserMayWarn'));
  if (leadsElsewhere) outputService.report(say('done.leadsElsewhere'));
  if (certificateEnds) {
    outputService.report(say('done.certificateEnds', { date: certificateEnds.slice(0, 10) }));
  }
}

/** Runs an action and hands every failure to the one place that prints errors. */
const guarded =
  <Args extends unknown[]>(run: (...args: Args) => void | Promise<void>) =>
  async (...args: Args): Promise<void> => {
    try {
      await run(...args);
    } catch (error) {
      handleError(error);
    }
  };

export function registerBlueprintCommands(program: Command): void {
  const blueprint = program
    .command('blueprint')
    .summary(t('commands.blueprint.descriptionShort'))
    .description(t('commands.blueprint.description'));

  blueprint
    .command('list')
    .summary(t('commands.blueprint.list.descriptionShort'))
    .description(t('commands.blueprint.list.description'))
    .action(guarded(() => printList()));

  blueprint
    .command('show')
    .summary(t('commands.blueprint.show.descriptionShort'))
    .description(t('commands.blueprint.show.description'))
    .argument('<app>', t('commands.blueprint.appArgument'))
    .action(guarded((app: string) => printShow(app)));

  blueprint
    .command('install')
    .summary(t('commands.blueprint.install.descriptionShort'))
    .description(t('commands.blueprint.install.description'))
    .argument('<app>', t('commands.blueprint.appArgument'))
    .requiredOption('-m, --machine <name>', t('commands.blueprint.install.machineOption'))
    .requiredOption('--repo <name>', t('commands.blueprint.install.repoOption'))
    .option('--size <size>', t('commands.blueprint.install.sizeOption'))
    .option('--answer <id=value...>', t('commands.blueprint.install.answerOption'))
    .addOption(
      new Option('--reach <state>', t('commands.blueprint.install.reachOption')).choices(REACHES)
    )
    .action(guarded((app: string, options: InstallOptions) => runInstall(app, options)));

  blueprint
    .command('publish')
    .summary(t('commands.blueprint.publish.descriptionShort'))
    .description(t('commands.blueprint.publish.description'))
    .argument('<ref>', t('options.repoRef'))
    .action(guarded((ref: string) => runPublish(ref)));
}
