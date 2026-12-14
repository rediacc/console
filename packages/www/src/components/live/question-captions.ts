/**
 * Server side only (player-chats.ts, solution-chat-loader.ts): the step captions of each path of a chat with a
 * question card. The step control's dots are the shown path's steps (operator decision, 2026-12-13), so each
 * answer has its own list: the captions of the chat's set (step-captions.ts STORY_CAPTIONS) in order, each tied to
 * a frame of that path (question-path.ts cueOf), resolved here into the indices the islands read.
 */

import {
  type AskingChat,
  type CueAnchor,
  cueOf,
  defaultBranchOf,
  pathFramesOf,
} from './question-path';
import { CAPTION_SETS, type CaptionSet, STORY_CAPTIONS } from './step-captions';

type Cue = readonly [step: string, at: CueAnchor];

/** Per chat and answer: the captions in order, each with the frame it starts at. */
export const PATH_CAPTIONS: Readonly<Record<string, Readonly<Record<string, readonly Cue[]>>>> = {
  'fix-a-cve': {
    'copy-first': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['safeCopy', 'row:c2'],
      ['copyClean', 'row:c3'],
      ['snapshot', 'row:c5'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['fixed', 'row:c7'],
    ],
    'pause-and-switch': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['paused', 'row:c2'],
      ['safeCopy', 'row:c3'],
      ['copyClean', 'row:c4'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['promoted', 'row:c7'],
    ],
    'switch-now': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['safeCopy', 'row:c2'],
      ['copyClean', 'row:c3'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['switched', 'resolved'],
    ],
    report: [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['reported', 'end'],
    ],
  },
  'check-backups': {
    'back-up-and-verify': [
      ['status', 'row:c1'],
      ['asks', 'asking'],
      ['snapshot', 'row:c2'],
      ['verify', 'row:c3'],
    ],
    'verify-others': [
      ['status', 'row:c1'],
      ['asks', 'asking'],
      ['verify', 'row:c2'],
    ],
    typed: [
      ['status', 'row:c1'],
      ['asks', 'asking'],
      ['snapshot', 'row:c2'],
      ['restoreTest', 'row:c3'],
    ],
  },
  'move-a-repo': {
    'snapshot-first': [
      ['asks', 'asking'],
      ['moveSnap', 'row:c1'],
      ['moving', 'row:c2'],
    ],
    'move-now': [
      ['asks', 'asking'],
      ['moving', 'row:c1'],
    ],
    'check-target': [
      ['asks', 'asking'],
      ['checkTarget', 'row:c1'],
    ],
  },
};

/** One path's captions: indices into the chat's caption set, and the frame each starts at. */
export interface PathCues {
  items: number[];
  cues: number[];
}

/** Every path of a chat with a card, by branch id; undefined for a chat without one (or without its table). */
export function pathCuesOf(chat: AskingChat): Record<string, PathCues> | undefined {
  const table = PATH_CAPTIONS[chat.id];
  const set = STORY_CAPTIONS[chat.id]?.set;
  if (!table || !set || !chat.branches) return undefined;
  const steps = Object.keys(CAPTION_SETS[set]);
  const out: Record<string, PathCues> = {};
  for (const branch of Object.keys(chat.branches)) {
    const frames = pathFramesOf(chat, branch);
    const cues = table[branch] ?? [];
    out[branch] = {
      items: cues.map(([step]) => steps.indexOf(step)),
      cues: cues.map(([, at]) => cueOf(frames, at)),
    };
  }
  return out;
}

/** The caption set of a chat with a card, and its default path's cues. */
export function storyOf(
  chat: AskingChat
): { set: CaptionSet; cues: readonly number[] } | undefined {
  const story = STORY_CAPTIONS[chat.id];
  const branch = defaultBranchOf(chat);
  const paths = pathCuesOf(chat);
  if (!story) return undefined;
  return branch && paths?.[branch] ? { set: story.set, cues: paths[branch].cues } : story;
}
