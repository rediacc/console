/** A refused tool call is repaired where nothing has to be guessed; the inputs are those a small model really wrote. */
import { AskFormInputSchema } from '@rediacc/shared/ai/form';
import { describe, expect, it } from 'vitest';
import { repairCall, repairedInput } from '../repair-call.js';

const form = (values: Record<string, unknown>) =>
  JSON.stringify({ title: 'Install', commands: [{ pathKey: 'blueprint install', values }] });
const valuesOf = (text: string | undefined) => JSON.parse(text ?? '{}').commands?.[0]?.values;

describe('a form', () => {
  it.each([
    [{ app: 'nextcloud', machine: 'prod-1', repo: {}, size: {} }],
    [{ app: 'nextcloud', machine: 'prod-1', repo: null }],
    [{ app: 'nextcloud', machine: 'prod-1', repo: { description: 'Name', options: ['a'] } }],
  ])('loses what answers no field: %j', (values) => {
    expect(AskFormInputSchema.safeParse(JSON.parse(form(values))).success).toBe(false);
    const repaired = repairedInput('ask_form', form(values));
    expect(valuesOf(repaired)).toEqual({ app: 'nextcloud', machine: 'prod-1' });
    expect(AskFormInputSchema.safeParse(JSON.parse(repaired ?? '')).success).toBe(true);
  });

  it('keeps every answer as it is, an empty text, a list and a switch too', () => {
    const values = { app: 'x', repo: '', tags: ['a', 'b'], force: false, size: 5 };
    expect(repairedInput('ask_form', form(values))).toBeUndefined();
    expect(valuesOf(repairedInput('ask_form', form({ ...values, more: {} })))).toEqual(values);
  });
});

describe('a search', () => {
  it('for a kind that does not exist looks everywhere', () => {
    const asked = JSON.stringify({ kind: 'blueprint', query: 'monitoring' });
    expect(JSON.parse(repairedInput('search', asked) ?? '')).toEqual({ query: 'monitoring' });
  });

  it('for a kind that exists stays', () => {
    expect(repairedInput('search', JSON.stringify({ kind: 'docs', query: 'x' }))).toBeUndefined();
  });
});

it('leaves every other tool, and what is no JSON, to the refusal', async () => {
  expect(repairedInput('repo_delete', JSON.stringify({ ref: {} }))).toBeUndefined();
  expect(repairedInput('ask_form', '{"title":')).toBeUndefined();
  expect(repairedInput('constructor', '{}')).toBeUndefined();
  const toolCall = { type: 'tool-call', toolCallId: 'c', toolName: 'repo_delete', input: '{}' };
  expect(await repairCall({ toolCall } as never)).toBeNull();
});
