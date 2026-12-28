import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { ReplayLabels, ScenarioTranscript } from './types';

const DEFAULT_CHIP_CLASS = 'sr-chip';

/**
 * The top-level fields of `AiMessageBodySchema` this replay renders. The coverage gate (CT4)
 * reads this list: a field of the schema that is neither here nor in
 * .ci/config/scenario-replay-not-shown.json turns the gate red.
 */
export const REPLAY_RENDERED_FIELDS = [
  'role',
  'text',
  'runs',
  'error',
  'question',
  'questionAnswer',
  'steps',
  'form',
  'formAnswer',
] as const;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

type Outcome = keyof ReplayLabels['outcome'];

// Literal class names, so the dead-css gate can see each one rendered.
const CHIP_CLASS: Record<string, string> = {
  ok: 'sr-chip sr-chip-ok',
  submitted: 'sr-chip sr-chip-submitted',
  answered: 'sr-chip sr-chip-answered',
  warnings: 'sr-chip sr-chip-warnings',
  held: 'sr-chip sr-chip-held',
  failed: 'sr-chip sr-chip-failed',
  refused: 'sr-chip sr-chip-refused',
  rejected: 'sr-chip sr-chip-rejected',
  cancelled: 'sr-chip sr-chip-cancelled',
  hidden: 'sr-chip sr-chip-hidden',
  skipped: 'sr-chip sr-chip-skipped',
};

function chip(kind: string, label: string): string {
  return `<span class="${CHIP_CLASS[kind] ?? DEFAULT_CHIP_CLASS}">${esc(label)}</span>`;
}

function commandRow(
  line: string,
  outcome: Outcome | undefined,
  rows: number | undefined,
  l: ReplayLabels
): string {
  const status = outcome ? chip(outcome, l.outcome[outcome]) : '';
  const count = rows === undefined ? '' : `<span class="sr-rows">${esc(l.rows(rows))}</span>`;
  return (
    `<div class="sr-command" aria-label="${esc(l.commandRan)}">` +
    `<code class="sr-command-line">${esc(line)}</code>${status}${count}</div>`
  );
}

function runOutcome(run: {
  ok?: boolean;
  warnings?: boolean;
  running?: boolean;
}): Outcome | undefined {
  // Its job went on after the reply, so the replay claims no end for it.
  if (run.running) return undefined;
  if (run.warnings) return 'warnings';
  if (run.ok === undefined) return undefined;
  return run.ok ? 'ok' : 'failed';
}

function questionCard(body: AiMessageBody, l: ReplayLabels): string {
  const record = body.questionAnswer;
  const questions = record?.questions ?? body.question?.questions ?? [];
  return questions
    .map((q, i) => {
      const answer = record?.answers[i];
      const picked = answer?.skipped
        ? chip('skipped', l.skipped)
        : [...(answer?.selected ?? []), ...(answer?.other ? [answer.other] : [])]
            .map((a) => `<span class="sr-answer">${esc(a)}</span>`)
            .join('');
      const options = q.options
        .map((o) => {
          const on = answer?.selected.includes(o.label) ? ' sr-option-picked' : '';
          return `<li class="sr-option${on}">${esc(o.label)}</li>`;
        })
        .join('');
      const state = answer ? chip('answered', l.answered) : '';
      return (
        `<section class="sr-card sr-question"><h4>${esc(q.header)} ${state}</h4>` +
        `<p>${esc(q.question)}</p><ul class="sr-options">${options}</ul>` +
        (picked ? `<p class="sr-picked">${picked}</p>` : '') +
        `</section>`
      );
    })
    .join('');
}

function formCard(body: AiMessageBody, l: ReplayLabels): string {
  const answer = body.formAnswer;
  const asked = body.form?.form;
  const title = asked ? `<h4>${esc(asked.title)}</h4>` : '';
  if (!answer) return `<section class="sr-card sr-form">${title}</section>`;
  const status = chip(answer.status, answer.status === 'submitted' ? l.submitted : l.cancelled);
  const commands = answer.commands
    .map((c) => {
      const values = Object.entries(c.values)
        .map(([k, v]) => `<li><span class="sr-key">${esc(k)}</span> ${esc(String(v))}</li>`)
        .join('');
      const secrets = Object.entries(c.secrets ?? {})
        .map(
          ([k, state]) =>
            `<li><span class="sr-key">${esc(k)}</span> ${chip(
              'hidden',
              l.hiddenFromAi
            )} <span class="sr-secret-state">${esc(
              state === 'provided' ? l.secretProvided : l.secretEmpty
            )}</span></li>`
        )
        .join('');
      return `<div class="sr-form-command"><code>${esc(c.pathKey)}</code><ul>${values}${secrets}</ul></div>`;
    })
    .join('');
  const reason = answer.reason ? `<p class="sr-reason">${esc(answer.reason)}</p>` : '';
  return `<section class="sr-card sr-form">${title}${status}${commands}${reason}</section>`;
}

function assistantBody(body: AiMessageBody, l: ReplayLabels): string {
  const known = new Set((body.runs ?? []).map((r) => r.toolCallId));
  const rows = (body.runs ?? []).map((r) =>
    commandRow(r.commandLine ?? r.pathKey, runOutcome(r), r.rows, l)
  );
  // Calls of the steps that no run ref covers (read-only tools and refused calls) keep their own row.
  for (const call of (body.steps ?? []).flatMap((s) => s.calls ?? [])) {
    if (known.has(call.toolCallId)) continue;
    const outcome = call.outcome === 'running' ? undefined : call.outcome;
    rows.push(commandRow(call.toolName, outcome, call.rows, l));
  }
  return rows.join('');
}

function message(body: AiMessageBody, l: ReplayLabels): string {
  const who = body.role === 'user' ? l.you : l.assistant;
  const text = body.text ? `<p class="sr-text">${esc(body.text)}</p>` : '';
  const error = body.error
    ? `<p class="sr-error">${chip('failed', l.error)} ${esc(body.error.message)}</p>`
    : '';
  const inner =
    (body.role === 'assistant' ? assistantBody(body, l) : '') +
    questionCard(body, l) +
    (body.form || body.formAnswer ? formCard(body, l) : '');
  return (
    `<article class="sr-message ${body.role === 'user' ? 'sr-user' : 'sr-assistant'}" data-sr-step>` +
    `<header class="sr-who">${esc(who)}</header>${text}${inner}${error}</article>`
  );
}

/** The static HTML of one transcript: caption first, then every message as a revealable step. */
export function renderReplay(transcript: ScenarioTranscript, l: ReplayLabels): string {
  const { envelope, messages } = transcript;
  if (messages.length === 0) throw new Error('scenario replay: the transcript has no messages');
  const caption = l.caption({
    date: envelope.runDate,
    version: envelope.cliVersion,
    model: envelope.model,
  });
  return (
    `<p class="sr-caption">${esc(caption)}</p>` +
    `<p class="sr-english-note">${esc(l.recordedInEnglish)}</p>` +
    `<div class="sr-thread">${messages.map((m) => message(m, l)).join('')}</div>`
  );
}
