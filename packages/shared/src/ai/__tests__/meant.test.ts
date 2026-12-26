import { describe, expect, it } from 'vitest';
import { commandsInstead, fieldsInstead } from '../meant.js';

describe('a field that does not exist', () => {
  const FIELDS = ['strategy', 'cron', 'datastore-path'] as const;

  it('hears its real name when only the spelling of the separator differs', () => {
    expect(fieldsInstead('datastore_path', FIELDS)).toBe('; its name is datastore-path');
  });

  it('hears a close name and the names there are', () => {
    expect(fieldsInstead('stratgy', FIELDS)).toBe(
      '; did you mean strategy? Its fields: strategy, cron, datastore-path'
    );
  });

  it('hears the names there are when none is close, bounded', () => {
    // W9: `name` for the field `strategy`; the bare refusal ended in a second guess.
    expect(fieldsInstead('name', FIELDS)).toBe('; its fields: strategy, cron, datastore-path');
    const many = Array.from({ length: 20 }, (_, i) => `option-${i}`);
    expect(fieldsInstead('name', many)).toMatch(/option-14 and 5 more$/);
    expect(fieldsInstead('name', [])).toBe('; it takes no fields');
  });
});

describe('a command that does not exist', () => {
  const COMMANDS = [
    'backup strategy set',
    'backup strategy bind',
    'backup schedule',
    'repo up',
  ] as const;

  it('hears the commands beside it', () => {
    expect(commandsInstead('backup strategy create', COMMANDS)).toBe(
      '; the commands of "backup strategy": backup strategy set, backup strategy bind'
    );
  });

  it('hears the command when a value was written into its path', () => {
    expect(commandsInstead('backup strategy set daily-2am', COMMANDS)).toBe(
      '; the command is "backup strategy set", and a value goes in a field of it'
    );
  });

  it('hears a close one, and nothing when none is near', () => {
    expect(commandsInstead('repoup', COMMANDS)).toBe('; did you mean "repo up"?');
    expect(commandsInstead('weather', COMMANDS)).toBe('');
  });
});
