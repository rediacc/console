import { describe, expect, it } from 'vitest';
import {
  AI_CHAT_IDS,
  aiChats,
  HOME_CHAT_IDS,
  homeChats,
  sampleChats,
} from '../../../data/sample-chats';
import en from '../../../i18n/translations/en.json';
import { AI_RECENTS, HOME_JOBS, HOME_RECENTS } from '../../stage/stage-data';
import { afterEnd, FIRST_AT, PICTURE_ACTS, pastEdge, pickedAt } from '../home-acts';
import { CAPTION_SETS, NAV_TEXT, STORY_CAPTIONS } from '../step-captions';

describe('the home player (one player in the hero)', () => {
  it('plays Fork, Backup, Migrate, then the vulnerability story', () => {
    expect(homeChats.map((c) => c.id)).toEqual([
      'fork-a-repo',
      'back-up-now',
      'move-shop',
      'fix-a-cve',
    ]);
    expect(homeChats.map((c) => c.id)).toEqual([...HOME_CHAT_IDS]);
  });

  it('tells each chat with a run picture or as a story, never neither', () => {
    for (const chat of homeChats) {
      const picture = PICTURE_ACTS[chat.id];
      const story = STORY_CAPTIONS[chat.id];
      expect(Boolean(picture) !== Boolean(story), chat.id).toBe(true);
      if (picture) expect(CAPTION_SETS[picture.set], chat.id).toBeDefined();
      expect(chat.intent, chat.id).toBeDefined();
    }
  });

  it('maps every sidebar recent to its chat, in the play order', () => {
    expect(HOME_RECENTS.map((r) => r.chat)).toEqual([...HOME_CHAT_IDS]);
    const keys = HOME_RECENTS.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of HOME_RECENTS) {
      expect(sampleChats.some((c) => c.id === r.chat)).toBe(true);
    }
  });

  it('names one job chip per home chat, in the play order, in at most 24 English characters', () => {
    expect(HOME_JOBS.map((j) => j.chat)).toEqual([...HOME_CHAT_IDS]);
    const keys = HOME_JOBS.map((j) => j.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const job of HOME_JOBS) {
      expect(job.en.length, job.key).toBeLessThanOrEqual(24);
      expect(homeChats.find((c) => c.id === job.chat)?.intent?.result, job.chat).toBeTruthy();
    }
  });

  it("keeps each job chip's English result key equal to its chat's result", () => {
    const results = (en as { home?: { hero?: { jobs?: { results?: Record<string, string> } } } })
      .home?.hero?.jobs?.results;
    for (const job of HOME_JOBS) {
      const chat = homeChats.find((c) => c.id === job.chat);
      expect(results?.[job.key], `home.hero.jobs.results.${job.key}`).toBe(chat?.intent?.result);
    }
  });

  it('counts chats as "Chat N of M"', () => {
    expect(NAV_TEXT.chat[1]).toBe('Chat {{current}} of {{total}}');
  });

  it('moves on at a chat end, past a step edge, and on a picked recent', () => {
    expect(afterEnd(FIRST_AT, HOME_CHAT_IDS.length)).toEqual({ index: 1, entry: 'start', key: 1 });
    expect(
      afterEnd({ index: HOME_CHAT_IDS.length - 1, entry: 'start', key: 4 }, HOME_CHAT_IDS.length)
    ).toEqual({
      index: 0,
      entry: 'start',
      key: 5,
    });
    expect(pastEdge(FIRST_AT, -1, HOME_CHAT_IDS.length)).toEqual({
      index: HOME_CHAT_IDS.length - 1,
      entry: 'end',
      key: 1,
    });
    expect(pastEdge(FIRST_AT, 1, HOME_CHAT_IDS.length)).toEqual({
      index: 1,
      entry: 'start',
      key: 1,
    });
    // A player of one chat (a solution or sector hero) does not wrap forward past its end: it keeps the finished
    // chat and its result; a step back still shows it finished.
    expect(pastEdge(FIRST_AT, 1, 1)).toBe(FIRST_AT);
    expect(pastEdge(FIRST_AT, -1, 1)).toEqual({ index: 0, entry: 'end', key: 1 });
    // Picking the chat shown starts it again (a new key remounts it).
    expect(pickedAt({ index: 2, entry: 'end', key: 7 }, 2)).toEqual({
      index: 2,
      entry: 'start',
      key: 8,
    });
  });
});

describe('the /ai hero (the same player with the AI chats)', () => {
  it('leads with the approval story, then a read-only check and a fork', () => {
    expect(aiChats.map((c) => c.id)).toEqual(['fix-a-cve', 'check-backups', 'fork-a-repo']);
    expect(aiChats.map((c) => c.id)).toEqual([...AI_CHAT_IDS]);
    // The lead chat holds a command for a passkey: the approval story.
    const calls = (aiChats[0]?.messages ?? [])
      .flatMap((m) => m.steps ?? [])
      .flatMap((s) => s.calls ?? []);
    expect(calls.some((c) => c.outcome === 'held')).toBe(true);
    for (const chat of aiChats) expect(chat.intent, chat.id).toBeDefined();
  });

  it('maps every sidebar recent to its chat, in the play order', () => {
    expect(AI_RECENTS.map((r) => r.chat)).toEqual([...AI_CHAT_IDS]);
    const keys = AI_RECENTS.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
