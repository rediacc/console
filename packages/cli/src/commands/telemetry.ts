/** `rdc telemetry off|on|status`: the switch for usage data, for this whole device. */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { consentLanguage } from '../services/core/context-language.js';
import { outputService } from '../services/core/output.js';
import { askTelemetryQuestion, personCanAnswer } from '../services/telemetry/telemetry-question.js';
import {
  type TelemetryState,
  telemetryState,
  telemetrySwitchPath,
  writeTelemetryAnswer,
} from '../services/telemetry/telemetry-switch.js';
import { handleError } from '../utils/errors.js';
import { personOnlyValue } from '../utils/person-only.js';

/** Why it is on or off, as a sentence. */
function reasonLine(state: TelemetryState): string {
  switch (state.reason) {
    case 'environment':
      return t('commands.telemetry.reason.environment');
    case 'ci':
      return t('commands.telemetry.reason.ci');
    case 'unreadable':
      return t('commands.telemetry.reason.unreadable', { file: telemetrySwitchPath() });
    case 'outdated':
      return t('commands.telemetry.reason.outdated');
    case 'setting':
      return state.enabled
        ? t('commands.telemetry.reason.settingOn')
        : t('commands.telemetry.reason.settingOff');
    default:
      return t('commands.telemetry.reason.unanswered');
  }
}

function stateLines(state: TelemetryState): string {
  const headline = state.enabled
    ? t('commands.telemetry.stateOn')
    : t('commands.telemetry.stateOff');
  return `${headline}\n${reasonLine(state)}`;
}

export function registerTelemetryCommand(program: Command): void {
  const telemetry = program
    .command('telemetry')
    .summary(t('commands.telemetry.descriptionShort'))
    .description(t('commands.telemetry.description'));

  telemetry
    .command('off')
    .summary(t('commands.telemetry.off.descriptionShort'))
    .description(t('commands.telemetry.off.description'))
    .action(() => {
      try {
        writeTelemetryAnswer('off', consentLanguage());
        outputService.report(stateLines(telemetryState()));
      } catch (error) {
        handleError(error);
      }
    });

  telemetry
    .command('on')
    .summary(t('commands.telemetry.on.descriptionShort'))
    .description(t('commands.telemetry.on.description'))
    .action(async () => {
      try {
        if (!personCanAnswer()) throw personOnlyValue(t('commands.telemetry.on.personOnly'));
        await askTelemetryQuestion();
        outputService.report(stateLines(telemetryState()));
      } catch (error) {
        handleError(error);
      }
    });

  // telemetry status [--json]
  telemetry
    .command('status')
    .summary(t('commands.telemetry.status.descriptionShort'))
    .description(t('commands.telemetry.status.description'))
    .option('--json', t('options.json'))
    .action((options: { json?: boolean }) => {
      try {
        const state = telemetryState();
        const json = options.json === true || program.opts().output === 'json';
        const answer = { ...state, file: telemetrySwitchPath() };
        outputService.print(json ? JSON.stringify(answer, null, 2) : stateLines(state));
      } catch (error) {
        handleError(error);
      }
    });
}
