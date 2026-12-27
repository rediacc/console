/** What a model reads of the form: plain words and no rule, while the check behind it is the whole one. */
import { asSchema } from 'ai';
import { describe, expect, it } from 'vitest';
import { askFormSchema } from '../form-schema.js';

const read = async () => JSON.stringify(await asSchema(askFormSchema).jsonSchema);

describe('the form as a model reads it', () => {
  it('names no rule a small model would copy, and says what a value is', async () => {
    const text = await read();
    expect(text).not.toMatch(/propertyNames|pattern|minLength|maxLength|anyOf|\$schema/);
    const { properties } = JSON.parse(text);
    const { values, pathKey, heading } = properties.commands.items.properties;
    expect(values.description).toContain('{"machine": "prod-1"');
    expect(values.additionalProperties).toEqual({ type: 'string' });
    expect([pathKey.type, heading.type]).toEqual(['string', 'string']);
    expect(Object.keys(properties)).toEqual(['title', 'intro', 'commands', 'links']);
  });

  it.each([
    [{ app: 'nextcloud', force: true, tags: ['a'] }, true],
    [{ app: { nextcloud: true } }, false],
    [{ 'bad name': 'x' }, false],
  ])('is checked by the whole schema: %j', async (values, isGood) => {
    const input = { title: 'x', commands: [{ pathKey: 'machine add', values }] };
    expect((await asSchema(askFormSchema).validate?.(input))?.success).toBe(isGood);
  });
});
