/**
 * The description resolver recovers an i18n key from Commander's rendered English
 * string. A value that is only a placeholder (e.g. "{{detail}}") compiles to a
 * match-anything pattern, so it must never be offered as the key of another
 * command's description (d55b83bc.1-.3: the root -V option and repo push
 * --to-machine resolved to commands.server.ai.reasons.too-small).
 */
import { describe, expect, it } from 'vitest';
import { createDescriptionResolver } from '../../../scripts/lib/command-tree-lib.js';

describe('createDescriptionResolver', () => {
  const resolver = createDescriptionResolver({
    commands: {
      ai: { reasons: { 'too-small': '{{detail}}' } },
      push: { optionTo: 'Target machine' },
      greet: { hello: 'Hello {{name}}!' },
      blank: { empty: '', spaces: '   ', padded: '{{a}}  {{b}}' },
    },
  });

  it('never maps a description to a placeholder-only value', () => {
    expect(resolver.findDescriptionKey('output the version number')).toBeNull();
    expect(resolver.findDescriptionKey('')).toBeNull();
  });

  it('never maps a description to an empty or whitespace-only value', () => {
    expect(resolver.findDescriptionKey('')).toBeNull();
    expect(resolver.findDescriptionKey('   ')).toBeNull();
    expect(resolver.findDescriptionKey('x  y')).toBeNull();
  });

  it('still resolves exact values and templates with literal text', () => {
    expect(resolver.findDescriptionKey('Target machine')).toBe('commands.push.optionTo');
    expect(resolver.findDescriptionKey('Hello Bob!')).toBe('commands.greet.hello');
  });
});
