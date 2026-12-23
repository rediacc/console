import { describe, expect, it } from 'vitest';
import { AI_MESSAGE_MAX_BYTES, AiMessageBodySchema } from '../seal.js';
import {
  AI_SUGGESTION_ARGS_MAX,
  AI_SUGGESTION_LABEL_MAX,
  AI_SUGGESTION_MAX_BYTES,
  AI_SUGGESTIONS_MAX,
  AiSuggestionSchema,
  AiSuggestionsSchema,
  cliLineOf,
  cliSpellingOfTool,
  rewriteToolIds,
} from '../suggestion.js';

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
    // Never a command, even if the CLI gets one of that name.
    expect(cliSpellingOfTool('search', new Set(['search']))).toBeUndefined();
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

describe('the bounds of a suggestion', () => {
  it('refuses more than the argument cap on either side, and a long argument name', () => {
    const many = Object.fromEntries(
      Array.from({ length: AI_SUGGESTION_ARGS_MAX + 1 }, (_, i) => [`a${i}`, 'x'])
    );
    const atCap = Object.fromEntries(
      Array.from({ length: AI_SUGGESTION_ARGS_MAX }, (_, i) => [`a${i}`, 'x'])
    );
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, params: atCap }).success).toBe(true);
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, params: many }).success).toBe(false);
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, positionals: many }).success).toBe(false);
    expect(
      AiSuggestionSchema.safeParse({ ...SUGGESTION, params: { ['n'.repeat(65)]: 'x' } }).success
    ).toBe(false);
  });

  it('refuses a suggestion over its byte budget, so a full array always fits a sealed message', () => {
    // Each value is within its own bound (50 strings of 1000), yet the whole is far over budget.
    const wide = { list: Array.from({ length: 50 }, () => 'v'.repeat(1000)) };
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, params: wide }).success).toBe(false);
    const fits = { list: Array.from({ length: 5 }, () => 'v'.repeat(1000)) };
    expect(AiSuggestionSchema.safeParse({ ...SUGGESTION, params: fits }).success).toBe(true);
    const full = Array.from({ length: AI_SUGGESTIONS_MAX }, () => ({
      ...SUGGESTION,
      label: 'L'.repeat(AI_SUGGESTION_LABEL_MAX),
      commandLine: 'c'.repeat(4000),
      params: { list: Array.from({ length: 3 }, () => 'v'.repeat(1000)) },
    }));
    const parsed = AiSuggestionsSchema.safeParse(full);
    expect(parsed.success).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(full)).byteLength).toBeLessThanOrEqual(
      AI_SUGGESTIONS_MAX * AI_SUGGESTION_MAX_BYTES
    );
    expect(AI_SUGGESTIONS_MAX * AI_SUGGESTION_MAX_BYTES).toBeLessThan(AI_MESSAGE_MAX_BYTES);
  });

  it('refuses a label over its length bound', () => {
    expect(
      AiSuggestionSchema.safeParse({
        ...SUGGESTION,
        label: 'L'.repeat(AI_SUGGESTION_LABEL_MAX + 1),
      }).success
    ).toBe(false);
  });
});
