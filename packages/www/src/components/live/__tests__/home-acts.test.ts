import { describe, expect, it } from 'vitest';
import { HOME_CHAT_IDS, homeChats, sampleChats } from '../../../data/sample-chats';
import { HOME_RECENTS } from '../../stage/stage-data';
import { afterEnd, FIRST_AT, PICTURE_ACTS, pastEdge, pickedAt } from '../home-acts';
import { CAPTION_SETS, NAV_TEXT, STORY_CAPTIONS } from '../step-captions';

describe('the home player (one player in the hero)', () => {
  it('plays Fork, Backup, Migrate, then the vulnerability story', () => {
    expect(homeChats.map((c) => c.id)).toEqual([
      'fork-a-repo',
      'back-up-now',
      'move-billing-api',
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
    // Picking the chat shown starts it again (a new key remounts it).
    expect(pickedAt({ index: 2, entry: 'end', key: 7 }, 2)).toEqual({
      index: 2,
      entry: 'start',
      key: 8,
    });
  });
});
