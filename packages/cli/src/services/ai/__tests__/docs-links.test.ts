import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { WK_SITE_ORIGIN as SITE } from '@rediacc/shared/config/well-known.generated';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it } from 'vitest';
import { DocsLinks } from '../docs-links.js';
import { runAiTurn } from '../loop.js';
import { docsPages } from '../search/tool.js';

const PAGES = new Set(['repo-freeze', 'account-management']);

/** What the page shows of a text that arrives in pieces of `size` characters. */
function shown(text: string, size: number): string {
  const links = new DocsLinks(PAGES);
  let out = '';
  for (let at = 0; at < text.length; at += size) out += links.push(text.slice(at, at + size));
  return out + links.flush();
}

const everySize = (text: string) => [1, 3, 7, 1000].map((size) => shown(text, size));
const all = (text: string) => [text, text, text, text];

it('keeps only the words of a link to a docs page that does not exist', () => {
  expect(everySize(`Use thaw. [rdc repo thaw](${SITE}/en/docs/repo-thaw) Done.`)).toEqual(
    all('Use thaw. rdc repo thaw Done.')
  );
  expect(everySize('See [undelete](https://docs.rediacc.com/commands/backup_undelete).')).toEqual(
    all('See undelete.')
  );
  expect(everySize('See [thaw](/en/docs/repo-thaw).')).toEqual(all('See thaw.'));
  expect(everySize(`見 [解凍](${SITE}/zh-Hant/docs/repo-thaw)。`)).toEqual(all('見 解凍。'));
});

it('sends a bare address of such a page to the docs start page', () => {
  expect(everySize(`More: ${SITE}/en/docs/repo-thaw.`)).toEqual(all(`More: ${SITE}/en/docs.`));
});

it('leaves every real page, any language and any other address as written', () => {
  for (const text of [
    `[Members](${SITE}/en/docs/account-management#members-and-roles)`,
    `[Mitglieder](${SITE}/de/docs/account-management)`,
    `[成員](${SITE}/zh-Hant/docs/account-management)`,
    `${SITE}/en/docs/repo-freeze/`,
    `${SITE}/en/docs`,
    `[Terms](${SITE}/legal/terms) and https://example.com/en/docs/none`,
    'curl https://localhost/docs/x -H "a: [b]" [not a link] arr[0](x) h',
    '- [ ] open\n- [x] done [',
  ]) {
    expect(everySize(text)).toEqual(all(text));
  }
});

it('holds back no more than a link that has begun', () => {
  const links = new DocsLinks(PAGES);
  expect(links.push('Plain words are not held. ')).toBe('Plain words are not held. ');
  expect(links.push('[a')).toBe('');
  expect(links.push(' list\nnext')).toBe('[a list\nnext');
});

it('judges by the pages there are', async () => {
  const pages = await docsPages();
  for (const page of ['account-management', 'cli-application', 'rules-of-rediacc-security']) {
    expect(pages?.has(page), page).toBe(true);
  }
  expect(pages?.has('repo-thaw')).toBe(false);
});

it('shows a turn no link to a page that does not exist, and loses no other word', async () => {
  const id = 't';
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const words = ['Run it. [tha', `w](${SITE}/en/docs/re`, 'po-thaw) and [mem', 'bers'];
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id },
          ...words.map((delta) => ({ type: 'text-delta' as const, id, delta })),
          { type: 'text-end', id },
          { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
        ],
      }),
    }),
  });
  const events: AiEvent[] = [];
  await runAiTurn({
    model,
    tools: {},
    messages: [{ role: 'user', content: 'How do I thaw a repo?' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'tok',
  });
  const text = events.flatMap((e) => (e.type === 'text_delta' ? [e.text] : [])).join('');
  expect(text).toBe('Run it. thaw and [members');
  expect(events.at(-1)).toMatchObject({ type: 'finish', reason: 'stop' });
});
