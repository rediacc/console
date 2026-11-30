import { describe, expect, it } from 'vitest';
import { AiMessageBodySchema } from '../seal.js';
import { AiSuggestionSchema, cliLineOf, cliSpellingOfTool, rewriteToolIds } from '../suggestion.js';

const PATHS = new Set(['repo up', 'repo list', 'machine status', 'job status']);

const SUGGESTION = {
  pathKey: 'repo up',
  params: { machine: 'hostinger' },
  positionals: { ref: 'mail:testa' },
  commandLine: 'rdc repo up mail:testa --machine hostinger',
  label: 'Start mail:testa',
};

describe('tool ids in a reply', () => {
  it('are written in CLI form: repo_up reads as rdc repo up', () => {
    expect(rewriteToolIds('To start it, run repo_up on mail:testa.', PATHS)).toBe(
      'To start it, run `rdc repo up` on mail:testa.'
    );
  });

  it('keep an inline code span a single span, and leave fenced blocks as written', () => {
    expect(rewriteToolIds('Run `repo_up mail:testa` now.', PATHS)).toBe(
      'Run `rdc repo up mail:testa` now.'
    );
    const fenced = '```\nrepo_up\n```';
    expect(rewriteToolIds(fenced, PATHS)).toBe(fenced);
  });

  it('spell a registry view with its switch, and leave helpers and unknown words alone', () => {
    expect(cliSpellingOfTool('machine_repos', PATHS)).toBe('rdc machine status --repositories');
    expect(cliSpellingOfTool('result_query', PATHS)).toBeUndefined();
    expect(rewriteToolIds('result_query and snake_case stay', PATHS)).toBe(
      'result_query and snake_case stay'
    );
  });
});

describe('a suggestion', () => {
  it('prints its command in CLI form, positionals first', () => {
    expect(cliLineOf(SUGGESTION)).toBe('rdc repo up mail:testa --machine hostinger');
    expect(
      cliLineOf({ pathKey: 'repo list', params: { all: true, quiet: false }, positionals: {} })
    ).toBe('rdc repo list --all');
  });

  it('rides a sealed assistant body, strictly', () => {
    const body = { role: 'assistant', text: 'Ready.', suggestions: [SUGGESTION] };
    expect(AiMessageBodySchema.parse(body)).toEqual(body);
    expect(() =>
      AiMessageBodySchema.parse({ ...body, suggestions: [{ ...SUGGESTION, output: 'x' }] })
    ).toThrow();
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, params: { x: { y: 1 } } }).success).toBe(
      false
    );
  });
});
