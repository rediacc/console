/**
 * What an AI reads about one app: the fields under the names that the form of the chat takes, since a small model copies
 * what it sees, and what only the person answers. An AI without a form (in a terminal, or connected over MCP) hands the
 * person the line instead.
 */

import { APP_FIELD, askFieldName, INSTALL_PATH } from '@rediacc/shared/ai/form-asks';
import type { BlueprintAsk, BlueprintShowView } from '@rediacc/shared/blueprint';
import { reachAsk } from './reach-guidance.js';

export interface AppForAi {
  name: string;
  does: string;
  needs: string;
  notOffered?: string;
  command?: string;
  fields?: Record<string, string>;
  onlyThePerson?: string[];
  takesMinutes?: number;
  line?: string;
}

/** The fields of the command itself, in the words of a question. */
const PLACE = {
  machine: 'On which machine?',
  repo: 'What should it be called there?',
  size: 'How much room does it get, for example 20G? May stay empty',
};

function questionOf({ label, choices, default: preset }: BlueprintAsk): string {
  const notes = [
    ...(choices ? [`one of: ${choices.join(', ')}`] : []),
    ...(preset === undefined ? [] : [`without an answer: ${preset}`]),
  ];
  return notes.length > 0 ? `${label} (${notes.join('; ')})` : label;
}

export function appForAi(view: BlueprintShowView): AppForAi {
  const { name, does, needs, asks, app, takesMinutes, notOffered } = view;
  const domain = needs.domain === 'none' ? '' : `, an own domain is ${needs.domain}`;
  const about = {
    name,
    does,
    needs: `${needs.memoryGb} GB of memory, ${needs.diskGb} GB of disk${domain}`,
  };
  if (notOffered || !app) return { ...about, ...(notOffered ? { notOffered } : {}) };
  const open = asks.filter(({ secret }) => !secret);
  const answers = open.map((ask) => [askFieldName(ask), questionOf(ask)] as const);
  return {
    ...about,
    command: INSTALL_PATH,
    fields: { [APP_FIELD]: app, ...PLACE, ...Object.fromEntries(answers) },
    onlyThePerson: [
      ...asks.filter(({ secret }) => secret).map(({ label }) => label),
      reachAsk().label,
    ],
    ...(takesMinutes ? { takesMinutes } : {}),
    line: [
      `rdc ${INSTALL_PATH} ${app} --machine <machine> --repo <name>`,
      ...open.map(({ id }) => `--answer ${id}=<answer>`),
    ].join(' '),
  };
}
