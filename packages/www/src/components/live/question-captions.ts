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
    // Every answer of the card plays the same number of steps, so the count never shrinks after the pick (cards fix
    // 2026-12-14, item 7); the skip, typed by the visitor, ends at once.
    rehearse: [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['scope', 'ask:q2'],
      ['copyRuns', 'row:c3'],
      ['copyClean', 'row:c4'],
      ['saved', 'row:c6'],
      ['signs', 'lastApproval'],
      ['fixed', 'row:c8'],
    ],
    'in-place': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['scopeOnly', 'ask:q2'],
      ['snapshot', 'row:c2'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['restarted', 'resolved'],
      ['fixed', 'row:c4'],
    ],
    'promote-copy': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['scope', 'ask:q2'],
      ['copyRuns', 'row:c3'],
      ['copyClean', 'row:c4'],
      ['dataLoss', 'ask:q4'],
      ['signs', 'lastApproval'],
      ['promotedCopy', 'row:c8'],
    ],
    'pause-and-promote': [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['scope', 'ask:q2'],
      ['signsEach', 'held'],
      ['paused', 'resolved'],
      ['safeCopy', 'row:c4'],
      ['copyClean', 'row:c6'],
      ['promoted', 'row:c8'],
    ],
    skip: [
      ['exposure', 'row:c1'],
      ['asks', 'asking'],
      ['skipped', 'end'],
    ],
  },
  'safe-os-testing': {
    'in-place': [
      ['copy', 'row:c1'],
      ['asks', 'asking'],
      ['snapshot', 'row:c3'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['updated', 'row:c5'],
    ],
    swap: [
      ['copy', 'row:c1'],
      ['asks', 'asking'],
      ['dataLoss', 'ask:q2'],
      ['waiting', 'held'],
      ['signs', 'approval'],
      ['swapped', 'resolved'],
    ],
    discard: [
      ['copy', 'row:c1'],
      ['asks', 'asking'],
      ['waitingClick', 'held'],
      ['clicks', 'approval'],
      ['deleted', 'resolved'],
      ['liveChecked', 'row:c4'],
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
