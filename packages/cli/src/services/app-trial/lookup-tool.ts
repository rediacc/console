/**
 * The chat's tool for an app that is not among the ready-made ones (PLAN-unknown-apps.md UA5). NOT SWITCHED ON: no chat
 * offers it before the summary for the person and the trial exist (`chatTools` in serve/ai-chat-tools.ts).
 *
 * The model reads names of a fixed form and sentences of ours. The website of a project is a free text of a stranger, so it
 * goes to the page alone, as a link for the person.
 */
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { type FenceRedactor, fenceUntrusted } from '../ai/untrusted.js';
import type { FoundApp, LookupAnswer } from './lookup-client.js';

const APP_LOOKUP_TOOL = 'app_lookup';

const DESCRIPTION =
  'Finds the image, the version and the maker of an app by its name. Only after blueprint_list had no app that fits. Give the plain name, like "Miniflux", or the image the user named. Installs nothing.';

const inputSchema = z.strictObject({ name: z.string().trim().min(1).max(80) });

const NOT_NOW: Record<Extract<LookupAnswer, { status: 'unavailable' }>['why'], string> = {
  limited:
    'The search is used up for now. This says nothing about the app. Tell the user to try again in an hour.',
  unreachable:
    'The search does not answer now. This says nothing about the app. Tell the user to try again later.',
};
const NOTHING =
  'No image was found under this name. Ask the user for the exact name of the app or of its image.';
const RULE =
  'The first one fits best. Say its maker line as it stands here, and never call a maker proven that is not. The user decides whether it is the app they mean.';

const makerLine = ({ maker }: FoundApp): string =>
  maker.isProven ? 'maker proven' : 'MAKER NOT PROVEN: anybody could have made this image';

function lineOf(app: FoundApp, at: number): string {
  const facts = [
    `${at + 1}. ${app.image}`,
    `version ${app.version}`,
    ...(app.release ? [`the project itself is at ${app.release}`] : []),
    makerLine(app),
    ...(app.project ? [`project github.com/${app.project.repository}`] : []),
  ];
  return facts.join(' | ');
}

/** What the model reads of an answer. */
export function lookupText(answer: LookupAnswer): string {
  if (answer.status === 'unavailable') return NOT_NOW[answer.why];
  if (answer.candidates.length === 0) return NOTHING;
  return [...answer.candidates.map(lineOf), RULE].join('\n');
}

/** The tool over one chat; `ask` is {@link lookUpApp} for its person. */
export function appLookupTool(
  ask: (name: string) => Promise<LookupAnswer>,
  redactor: FenceRedactor
): ToolSet {
  return {
    [APP_LOOKUP_TOOL]: tool({
      description: DESCRIPTION,
      inputSchema,
      execute: async ({ name }) => {
        const answer = await ask(name);
        const isOk = answer.status === 'searched';
        return {
          status: isOk ? 'ok' : 'failed',
          exitCode: isOk ? 0 : 1,
          output: fenceUntrusted(lookupText(answer), redactor).text,
        };
      },
    }),
  };
}
