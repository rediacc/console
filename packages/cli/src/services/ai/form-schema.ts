/**
 * The input of `ask_form` as a model reads it. The schema that checks it names patterns, lengths, `propertyNames` and
 * four kinds of value for a field; a small model copies those words into the form (`{"nextcloud": true}` in place of
 * "nextcloud"). So the shape is said in plain words with an example, and every rule still stands in the check.
 */
import { type AskFormInput, AskFormInputSchema } from '@rediacc/shared/ai/form';
import { jsonSchema } from 'ai';
import { z } from 'zod';
import { meantForm } from './form-meant.js';

/** Words of a schema that say how a value is checked and not what it is. */
const RULES = new Set(['$schema', 'pattern', 'minLength', 'maxLength', 'propertyNames']);

const VALUES = {
  type: 'object',
  description:
    'Field name to its answer as text (true or false for a switch), for example {"machine": "prod-1", "size": "20G"}. Leave out every field the person has said nothing about.',
  additionalProperties: { type: 'string' },
};

/** `schema` without its rules; the values of a command get the plain description. */
function plain(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(plain);
  if (typeof schema !== 'object' || schema === null) return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([word]) => !RULES.has(word))
      .map(([word, inner]) => [word, isValues(word, inner) ? VALUES : plain(inner)])
  );
}

/** The one open object of a form: the values of a command, by field. */
const isValues = (name: string, inner: unknown): boolean =>
  name === 'values' && typeof inner === 'object' && inner !== null && 'propertyNames' in inner;

export const askFormSchema = jsonSchema<AskFormInput>(
  plain(z.toJSONSchema(AskFormInputSchema, { io: 'input' })) as Parameters<typeof jsonSchema>[0],
  {
    validate: (value) => {
      const read = AskFormInputSchema.safeParse(meantForm(value));
      return read.success
        ? { success: true, value: read.data }
        : { success: false, error: read.error };
    },
  }
);
