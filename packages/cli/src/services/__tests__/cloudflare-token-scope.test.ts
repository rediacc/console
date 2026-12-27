/** A new Cloudflare token: one domain or none of it is saved from a chat, and a person at a terminal hears the same as a warning. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Answer, CloudflareStandIn, ok, REFUSED_TOKEN } from './cloudflare-stand-in.js';

const { cloudflare, warned } = vi.hoisted(() => ({
  cloudflare: {} as { server: import('./cloudflare-stand-in.js').CloudflareStandIn },
  warned: [] as string[],
}));
vi.mock('node:https', async (actual) => ({
  ...(await actual<typeof import('node:https')>()),
  request: (options: object, onAnswer: never) => cloudflare.server.request(options, onAnswer),
}));
vi.mock('../core/output.js', () => ({
  outputService: { warn: (text: string) => warned.push(text) },
}));

import { withExecutorPrincipal } from '../account/executor-principal.js';
import { checkTokenScope } from '../provision/cloudflare-token-scope.js';

const TOKEN = 'stand-in-token';
const server = new CloudflareStandIn();
beforeAll(async () => {
  cloudflare.server = server;
  await server.start();
});
afterAll(() => server.stop());
beforeEach(() => {
  warned.length = 0;
});

const inChat = () =>
  withExecutorPrincipal({ tokenId: 'token-1' }, () => checkTokenScope(TOKEN)).then(
    () => 'saved',
    (error: Error) => error.message
  );
const zones = (count: number) => ok(Array.from({ length: count }, (_, at) => ({ id: `z${at}` })));

describe('a new token', () => {
  it('for one domain is taken in silence', async () => {
    server.answer = () => zones(1);
    expect(await inChat()).toBe('saved');
    await checkTokenScope(TOKEN);
    expect(warned).toEqual([]);
  });

  it.each<[string, Answer, RegExp]>([
    ['two domains', zones(2), /more than one domain/],
    ['no domain', zones(0), /sees no domain/],
    ['one that Cloudflare refuses', REFUSED_TOKEN, /does not accept/],
    ['one nobody could ask about', { status: 503, body: {} }, /could not be asked/],
  ])('for %s is refused in a chat and only said at a terminal', async (_what, answer, words) => {
    server.answer = () => answer;
    const refusal = await inChat();
    expect(refusal).toMatch(words);
    expect(refusal).not.toContain(TOKEN);
    expect(warned).toEqual([]);

    await checkTokenScope(TOKEN);
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatch(words);
    expect(warned[0]).not.toContain(TOKEN);
  });
});
