/**
 * The input of `ask_form`: a model reads the schema that checks it, and what a small model only wrote badly is taken as it
 * was meant (form-meant.ts) before that check. A description in plain words in place of the schema was measured on
 * 2026-12-27 and brought no more right answers (50 of 56 against 52), so there is one schema for both.
 */
import { type AskFormInput, AskFormInputSchema } from '@rediacc/shared/ai/form';
import { asSchema, jsonSchema } from 'ai';
import { type KnownNames, meantForm } from './form-meant.js';

/** The schema of one chat's form. `known` is asked for each form, since a name can be taken in between. */
export const askFormSchemaFor = (known: () => KnownNames) =>
  jsonSchema<AskFormInput>(() => asSchema(AskFormInputSchema).jsonSchema, {
    validate: (value) => {
      const read = AskFormInputSchema.safeParse(meantForm(value, known()));
      return read.success
        ? { success: true, value: read.data }
        : { success: false, error: read.error };
    },
  });
