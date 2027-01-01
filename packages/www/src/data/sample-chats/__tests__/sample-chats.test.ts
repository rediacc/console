import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { parseRdcCommand } from '../../../../scripts/lib/cli-reference-catalog.js';
import { fillRegions, REGIONS } from '../../../components/live/regions';
import {
  aiChats,
  HOME_CHAT_IDS,
  heroChats,
  homeChats,
  RESULT_MAX,
  SampleChatRefSchema,
  SampleChatSchema,
  sampleChats,
  WORRY_MAX,
} from '../index';

const dir = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));

type Message = (typeof sampleChats)[number]['messages'][number];
const callsOf = (m: Message) => (m.steps ?? []).flatMap((s) => s.calls ?? []);
const linesOf = (m: Message) => [
  ...(m.runs ?? []).flatMap((r) => (r.commandLine ? [r.commandLine] : [])),
  ...(m.suggestions ?? []).map((s) => s.commandLine),
];
const byName = (a: string, b: string) => a.localeCompare(b);

const isReply = (m: Message) => m.role === 'assistant';

/** What breaks the chat's step and length rules in one reply, if anything. */
function replyProblems(message: Message): string[] {
  const callIds = new Set(callsOf(message).map((c) => c.toolCallId));
  const problems = (message.runs ?? [])
    .filter((r) => !callIds.has(r.toolCallId))
    .map((r) => `run ref ${r.toolCallId} has no step call`);
  const sentences = message.text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 2) problems.push(`${sentences.length} sentences`);
  const chars = (message.steps ?? []).reduce((sum, s) => sum + (s.textChars ?? 0), 0);
  if (chars !== message.text.length) problems.push(`textChars ${chars} != ${message.text.length}`);
  return problems;
}

const SAID = ['title', 'text', 'worry', 'result', 'label', 'description', 'question'] as const;

/** Every sentence and label of a chat, without its commands and their raw output. */
function saidIn(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return (SAID as readonly string[]).includes(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => saidIn(item, key));
  return Object.entries(value ?? {}).flatMap(([k, v]) => saidIn(v, k));
}

describe('sample chats', () => {
  it('exports every JSON file in the folder', () => {
    expect(sampleChats.map((chat) => `${chat.id}.json`).sort(byName)).toEqual(
      [...files].sort(byName)
    );
    expect(sampleChats).toHaveLength(6);
    expect(heroChats.map((chat) => chat.id)).toEqual([
      'fork-a-repo',
      'check-backups',
      'move-a-repo',
      'fix-a-cve',
    ]);
  });

  it("follows the film on the home page: a company's orders system, and a copy, never a fork, in the words", () => {
    for (const chat of [...homeChats, ...aiChats]) {
      expect(JSON.stringify({ ...chat, id: '', source: '' }), chat.id).not.toMatch(/\bshop\b/i);
      for (const said of saidIn(chat)) {
        expect(said, chat.id).not.toMatch(/\bfork/i);
        // The app's name as a subject reads as the things themselves: "orders takes no orders".
        expect(said, chat.id).not.toMatch(/\borders (now )?(is|was|runs|stays|shows|takes)\b/i);
      }
    }
  });

  describe.each(files)('%s', (file) => {
    const raw: unknown = JSON.parse(readFileSync(`${dir}${file}`, 'utf8'));
    const chat = SampleChatSchema.parse(raw);

    it('parses with the chat message schema', () => {
      for (const message of chat.messages) {
        expect(AiMessageBodySchema.safeParse(message).success).toBe(true);
      }
      expect(chat.messages[0]?.role).toBe('user');
    });

    it('names only commands the CLI catalog knows', () => {
      const lines = chat.messages.flatMap(linesOf);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(parseRdcCommand(line).ok, line).toBe(true);
      }
    });

    it('keeps run refs and step calls in step, and answers short', () => {
      expect(chat.messages.filter(isReply).flatMap(replyProblems)).toEqual([]);
    });

    it('holds invented data and house prose only', () => {
      const text = JSON.stringify(chat);
      expect(text).not.toMatch(/—|–/);
      expect(text).not.toMatch(/[\w.]+@[\w-]+\.[a-z]{2,}/i);
    });
  });

  it('rehearses the CVE fix: the fork and its start run on their own, production waits for the passkey', () => {
    const chat = sampleChats.find((c) => c.id === 'fix-a-cve');
    const outcomes = (chat?.messages ?? [])
      .flatMap(callsOf)
      .map((c) => `${c.toolCallId}:${c.outcome}${c.outcome === 'held' ? ` ${c.reason}` : ''}`);
    expect(outcomes).toEqual([
      'c1:ok',
      'c2:ok',
      'c3:ok',
      'c4:ok',
      'c5:ok',
      'c6:ok',
      'c7:held Waiting for your passkey',
      'c7:ok',
      'c8:ok',
      'c9:ok',
    ]);
  });

  describe('intent (the worry before a chat, the result after it)', () => {
    const longest = [...REGIONS].sort((a, b) => b.city.length - a.city.length)[0];
    const pair = { source: longest ?? REGIONS[0], target: longest ?? REGIONS[0] } as Parameters<
      typeof fillRegions
    >[1];

    it.each(sampleChats.map((c) => [c.id, c] as const))(
      '%s carries a short first-person intent',
      (_id, chat) => {
        const intent = chat.intent;
        expect(intent).toBeDefined();
        if (!intent) return;
        // At most three lines of the 14px cloud.
        expect(intent.worry.length).toBeLessThanOrEqual(WORRY_MAX);
        expect(intent.worry).toMatch(/\b(I|I'm|my|me)\b/);
        // No statistics in a worry.
        expect(intent.worry).not.toMatch(/\d+\s*%|most |every company/i);
        // At most two caption lines, with the longest city filled in.
        expect(fillRegions(intent.result, pair).length).toBeLessThanOrEqual(RESULT_MAX);
        expect(JSON.stringify(intent)).not.toMatch(/—|–/);
      }
    );

    it('refuses a worry over 60 characters', () => {
      const chat = sampleChats[0];
      const long = { ...chat, intent: { worry: 'x'.repeat(WORRY_MAX + 1), result: 'r' } };
      expect(SampleChatSchema.safeParse(long).success).toBe(false);
    });
  });

  it("keeps the fork prompt's reason clause", () => {
    const fork = sampleChats.find((c) => c.id === 'fork-a-repo');
    expect(fork?.messages[0]?.text).toContain('so I can');
  });

  it('lists the home player chats and the solution chat shapes', () => {
    expect(homeChats.map((c) => c.id)).toEqual([...HOME_CHAT_IDS]);
    expect(
      SampleChatRefSchema.safeParse({
        slug: 'environment-cloning',
        ref: 'fork-a-repo',
        intent: { worry: 'I need a copy.', result: 'Copy made.' },
      }).success
    ).toBe(true);
    const plain = { ...sampleChats[0], family: null, fixture: null };
    expect(SampleChatSchema.safeParse(plain).success).toBe(true);
    for (const family of ['destructive', 'inspect']) {
      expect(SampleChatSchema.safeParse({ ...sampleChats[0], family }).success).toBe(true);
    }
  });

  it('accepts every solution chat (src/data/sample-chats/solutions) with the real schemas', () => {
    const solutions = new URL('../solutions/', import.meta.url);
    const names = readdirSync(solutions).filter((n) => n.endsWith('.json'));
    for (const name of names) {
      const raw: unknown = JSON.parse(readFileSync(new URL(name, solutions), 'utf8'));
      const full = SampleChatSchema.safeParse(raw);
      const ref = SampleChatRefSchema.safeParse(raw);
      expect(full.success || ref.success, name).toBe(true);
    }
  });
});
