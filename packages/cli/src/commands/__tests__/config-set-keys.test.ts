/** The help of `config set` and its row in the command table name the keys that the command takes, and no others. */
import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { ROWS_A_C } from '../../config/command-reversibility-rows-a-c.js';
import { CONFIG_DEFAULT_KEYS } from '../../config/config-default-keys.js';
import { registerConfigCommands } from '../config.js';

const program = new Command();
registerConfigCommands(program);
const set = program.commands
  .find((c) => c.name() === 'config')
  ?.commands.find((c) => c.name() === 'set');

// The generators find a description by its English text in the catalog, so the catalog holds the keys and this compares.
describe('the texts of config set', () => {
  const named = `Set a default value (${Object.keys(CONFIG_DEFAULT_KEYS).join(', ')})`;

  it('name every key and nothing else', () => {
    expect([set?.summary(), set?.description()]).toEqual([named, named]);
  });

  it('also in the command table', () => {
    expect(JSON.stringify(ROWS_A_C['config set'])).toContain(`${named}. Changes state`);
  });
});
