/**
 * The chat's tool for an app that is not among the ready-made ones (PLAN-unknown-apps.md UA5). NOT SWITCHED ON: no chat
 * offers it before the summary for the person and the trial exist (`chatTools` in serve/ai-chat-tools.ts).
 *
 * The model reads names of a fixed form and sentences of ours. The website of a project is a free text of a stranger, so it
 * goes to the page alone, as a link for the person.
 */
import type { ImageOrigin } from '@rediacc/shared/app-lookup';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { type FenceRedactor, fenceUntrusted } from '../ai/untrusted.js';
import type { FoundApp, LookupAnswer } from './lookup-client.js';

const APP_LOOKUP_TOOL = 'app_lookup';

const DESCRIPTION =
  'Finds the image, the version and the origin of an app by its name. Only after blueprint_list had no app that fits. Give the plain name, like "Miniflux", or the image the user named. Installs nothing.';

const inputSchema = z.strictObject({ name: z.string().trim().min(1).max(80) });

const NOT_NOW: Record<Extract<LookupAnswer, { status: 'unavailable' }>['why'], string> = {
  limited:
    'The search is used up for now. This says nothing about the app. Tell the user to try again in an hour.',
  other_registry:
    'This registry is not searched, only Docker Hub and ghcr.io. This says nothing about the app.',
  unreachable:
    'The search does not answer now. This says nothing about the app. Tell the user to try again later.',
};
const NOTHING =
  'No image was found under this name. Ask the user for the exact name of the app or of its image.';
const RULE =
  'Offer them in this order and say the origin line of each as it stands here, never as "safe" or "trusted". The user decides which app they mean.';

const LINKS: Record<NonNullable<ImageOrigin['link']>, string> = {
  both_directions: 'the image and its project name each other',
  same_owner: 'the image and the project have the same owner',
};
const MARKS: Record<NonNullable<ImageOrigin['mark']>, string> = {
  docker_official: 'official image of Docker Hub',
  docker_verified: 'publisher checked by Docker Hub',
};
const UNKNOWN = 'ORIGIN UNKNOWN: anybody could have made this image';
/** The words for the person beside every image but an official one (main, 2026-12-27). */
export const NOT_CHECKED = 'Nobody has checked this image. It is up to you whether you trust it.';
const CUT =
  'The search was cut short before it found anything. This says nothing about the app. Tell the user to try again later.';
const THERE_CAN_BE_MORE = 'The search was cut short, so there can be others. Say so.';
const SIMILAR = 'There are more projects of a similar name. Say so.';

/** What is known, in words that say no more than that. */
function originLine({ mark, link, needsOwnYes }: ImageOrigin): string {
  const known = [mark && MARKS[mark], link && LINKS[link]].filter(Boolean);
  const text = known.length > 0 ? known.join(', ') : UNKNOWN;
  return needsOwnYes ? `${text}. Tell the user: "${NOT_CHECKED}"` : text;
}

function lineOf(app: FoundApp, at: number): string {
  const { project } = app;
  const facts = [
    `${at + 1}. ${app.image}`,
    ...(app.version ? [`version ${app.version}`] : []),
    ...(app.release ? [`the project itself is at ${app.release}`] : []),
    originLine(app.origin),
    ...(app.otherPlace
      ? [`Docker Hub can have it as ${app.otherPlace} too, which was not looked at`]
      : []),
    ...(project
      ? [`github.com/${project.repository}, ${project.stars} stars, since ${project.createdAt}`]
      : []),
  ];
  return facts.join(' | ');
}

/** What the model reads of an answer. */
export function lookupText(answer: LookupAnswer): string {
  if (answer.status === 'unavailable') return NOT_NOW[answer.why];
  if (answer.candidates.length === 0) return answer.isComplete ? NOTHING : CUT;
  const lines = answer.candidates.map(lineOf);
  return [
    ...lines,
    RULE,
    ...(answer.isComplete ? [] : [THERE_CAN_BE_MORE]),
    ...(answer.hasMoreProjects ? [SIMILAR] : []),
  ].join('\n');
}

/**
 * The tool over one chat; `ask` is {@link lookUpApp} for its person.
 *
 * @public BLOCKER: the chat takes the tool on with step UA5 of agent/plans/PLAN-unknown-apps.md, once the summary before an install stands; until then only its tests call it.
 */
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
