/**
 * The one question about usage data, asked at setup (`auth login`, `auth register`, `config init`) and by
 * `rdc telemetry on`.
 *
 * Only a person at a terminal can answer it. A script, a CI job, `--yes` and an AI agent never answer for a person: they are
 * not asked, and nothing is sent. Neither answer is preselected, and a person who leaves the question is not asked again in
 * this run and sends nothing.
 */
import { LEGAL_URLS } from '@rediacc/shared/legal';
import { consentText } from '../../i18n/consent.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { askInput } from '../../utils/prompt.js';
import { consentLanguage } from '../core/context-language.js';
import { currentRequestContext, writeStderr } from '../core/request-context.js';
import { telemetryState, writeTelemetryAnswer } from './telemetry-switch.js';

/** Whether a person sits at this terminal who can answer for themselves. */
export function personCanAnswer(): boolean {
  return (
    process.stdin.isTTY === true &&
    process.stderr.isTTY === true &&
    !process.env.CI &&
    process.env.REDIACC_YES !== '1' &&
    currentRequestContext() === undefined &&
    !isAgentEnvironment()
  );
}

/** Ask, and store the answer. Undefined when the person left the question without one. */
export async function askTelemetryQuestion(): Promise<'on' | 'off' | undefined> {
  const url = LEGAL_URLS.documentUrl('telemetry-policy', consentLanguage());
  writeStderr(`\n${consentText('cliUsageQuestion', { url })}\n\n`);
  let typed: string;
  try {
    typed = await askInput(consentText('cliUsagePrompt'), /^[yn]$/i);
  } catch {
    return undefined;
  }
  const answer = typed.toLowerCase() === 'y' ? 'on' : 'off';
  writeTelemetryAnswer(answer, consentLanguage());
  return answer;
}

/**
 * Ask at setup, once: only while this device holds no answer to the question as it reads today, and only when a yes would
 * have an effect. A failure to ask or to store never fails the setup.
 */
export async function askTelemetryAtSetup(): Promise<void> {
  try {
    const { reason } = telemetryState();
    if (reason !== 'unanswered' && reason !== 'outdated') return;
    if (!personCanAnswer()) return;
    const answer = await askTelemetryQuestion();
    if (!answer) return;
    const saved =
      answer === 'on' ? consentText('cliUsageSavedOn') : consentText('cliUsageSavedOff');
    writeStderr(`${saved}\n`);
  } catch {
    // Nothing is stored, so nothing is sent.
  }
}
