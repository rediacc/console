/** What a model reads of a form is the schema that checks it, and only what it wrote badly is repaired before the check. */
import { AskFormInputSchema } from '@rediacc/shared/ai/form';
import { asSchema } from 'ai';
import { describe, expect, it } from 'vitest';
import { askFormSchemaFor } from '../form-schema.js';

const askFormSchema = askFormSchemaFor(() => ({
  apps: [],
  machines: new Set<string>(),
  repositories: new Set(),
}));

describe('the schema of a form', () => {
  it('is the one of the check, without the kind, which the executor sets', async () => {
    const read = await asSchema(askFormSchema).jsonSchema;
    const whole = await asSchema(AskFormInputSchema).jsonSchema;
    const { kind, ...properties } = whole.properties ?? {};
    expect(kind).toBeDefined();
    expect(read).toEqual({ ...whole, properties });
    expect(Object.keys(read.properties ?? {})).toEqual(['title', 'intro', 'commands', 'links']);
  });

  it.each([
    [{ app: 'nextcloud', force: true, tags: ['a'] }, true],
    [{ app: { nextcloud: true } }, false],
    [{ 'bad name': 'x' }, false],
  ])('is checked whole: %j', async (values, isGood) => {
    const input = { title: 'x', commands: [{ pathKey: 'machine add', values }] };
    expect((await asSchema(askFormSchema).validate?.(input))?.success).toBe(isGood);
  });
});
