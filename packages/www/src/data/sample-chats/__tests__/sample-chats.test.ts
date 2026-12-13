import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without types
import { parseRdcCommand } from '../../../../scripts/lib/cli-reference-catalog.js';
import { SampleChatSchema, sampleChats } from '../index';

const dir = fileURLToPath(new URL('..', import.meta.url));
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));

describe('sample chats', () => {
  it('exports every JSON file in the folder', () => {
    expect(sampleChats.map((chat) => `${chat.id}.json`).sort()).toEqual([...files].sort());
    expect(sampleChats).toHaveLength(4);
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
      const lines = chat.messages.flatMap((m) => [
        ...(m.runs ?? []).flatMap((r) => (r.commandLine ? [r.commandLine] : [])),
        ...(m.suggestions ?? []).map((s) => s.commandLine),
      ]);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(parseRdcCommand(line).ok, line).toBe(true);
      }
    });

    it('keeps run refs and step calls in step, and answers short', () => {
      for (const message of chat.messages.filter((m) => m.role === 'assistant')) {
        const callIds = new Set(
          (message.steps ?? []).flatMap((s) => (s.calls ?? []).map((c) => c.toolCallId))
        );
        for (const runRef of message.runs ?? []) expect(callIds.has(runRef.toolCallId)).toBe(true);
        const sentences = message.text.split(/(?<=[.!?])\s+/).filter(Boolean);
        expect(sentences.length).toBeLessThanOrEqual(2);
        const chars = (message.steps ?? []).reduce((sum, s) => sum + (s.textChars ?? 0), 0);
        expect(chars).toBe(message.text.length);
      }
    });

    it('holds invented data and house prose only', () => {
      const text = JSON.stringify(chat);
      expect(text).not.toMatch(/—|–/);
      expect(text).not.toMatch(/[\w.]+@[\w-]+\.[a-z]{2,}/i);
    });
  });

  it('holds the CVE fix for approval before it runs', () => {
    const chat = sampleChats.find((c) => c.id === 'fix-a-cve');
    const outcomes = (chat?.messages ?? []).flatMap((m) =>
      (m.steps ?? []).flatMap((s) => (s.calls ?? []).map((c) => `${c.toolCallId}:${c.outcome}`))
    );
    expect(outcomes).toEqual(['c1:warnings', 'c2:held', 'c2:ok']);
  });
});
