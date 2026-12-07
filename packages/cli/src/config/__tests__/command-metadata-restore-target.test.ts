/**
 * The restore target (Design 8): `backup restore` makes a new repository named by `--as`, else by
 * the artifact's own name, so its metadata declares both and policy sees a creating call on a
 * named target. The option must name a real option of the command.
 */
import { describe, expect, it } from 'vitest';
import { createCli } from '../../cli.js';
import { COMMAND_METADATA } from '../command-metadata.js';

describe('backup restore createsGrand', () => {
  const declared = COMMAND_METADATA['backup restore']?.createsGrand;

  it('names the artifact positional and the --as option', () => {
    expect(declared).toEqual({ namePositional: 'artifact-ref', nameOption: 'as' });
  });

  it('names an option the command registers', () => {
    const backup = createCli().commands.find((c) => c.name() === 'backup');
    const restore = backup?.commands.find((c) => c.name() === 'restore');
    expect(restore?.options.map((o) => o.long)).toContain(`--${declared?.nameOption}`);
  });
});
