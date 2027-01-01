import { describe, expect, it } from 'vitest';
import { WK_CLAUDE_HAIKU_MODEL } from '../../config/well-known.generated.js';
import { CLAUDE_MODELS, fallbackModels, getPreset, mergeModelLists } from '../index.js';

describe('fallbackModels', () => {
  it('offers the Claude family for the Anthropic preset and any Anthropic Messages endpoint', () => {
    const ids = CLAUDE_MODELS.map((m) => m.id);
    expect(ids).toEqual([
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-opus-5-5',
      'claude-sonnet-5-6',
      'claude-sonnet-5-5',
      WK_CLAUDE_HAIKU_MODEL,
    ]);
    expect(
      fallbackModels({ preset: 'anthropic', format: 'anthropic-messages' }).map((m) => m.id)
    ).toEqual(ids);
    expect(fallbackModels({ format: 'anthropic-messages' }).map((m) => m.id)).toEqual(ids);
  });

  it('offers only the suggested model of an OpenAI-compatible preset, and nothing without one', () => {
    expect(
      fallbackModels({ preset: 'openai', format: 'openai-chat', suggestedModel: 'gpt-4.1' })
    ).toEqual([{ id: 'gpt-4.1' }]);
    expect(fallbackModels({ format: 'openai-chat' })).toEqual([]);
  });

  it("offers DeepSeek's own model on its Anthropic-format endpoint, never the Claude family", () => {
    const preset = getPreset('deepseek-anthropic');
    expect(
      fallbackModels({
        preset: 'deepseek-anthropic',
        format: 'anthropic-messages',
        suggestedModel: preset?.suggestedModel,
      })
    ).toEqual([{ id: 'deepseek-v4-pro' }]);
    // A preset-tagged Anthropic-format profile without the suggestion still never gets the Claude family.
    expect(fallbackModels({ preset: 'deepseek-anthropic', format: 'anthropic-messages' })).toEqual(
      []
    );
    // Control: a custom Anthropic-format endpoint still offers the Claude family.
    expect(fallbackModels({ preset: 'custom', format: 'anthropic-messages' })).toHaveLength(
      CLAUDE_MODELS.length
    );
  });

  it('keeps the Anthropic preset suggestion inside the fallback list', () => {
    const suggested = getPreset('anthropic')?.suggestedModel;
    expect(CLAUDE_MODELS.some((m) => m.id === suggested)).toBe(true);
    expect(suggested).toBe('claude-sonnet-5-6');
  });
});

describe('the gateway suggestions', () => {
  it('name a Sonnet by the id each gateway lists, never the retired Sonnet 4.5', () => {
    // openrouter.ai/api/v1/models and ai-gateway.vercel.sh/v1/models, both read on 2026-12-22.
    for (const id of ['openrouter', 'vercel-ai-gateway']) {
      expect(getPreset(id)?.suggestedModel).toBe('anthropic/claude-sonnet-5.6');
    }
    // Cloudflare's own endpoint names no current Sonnet, so the form asks for the model.
    expect(getPreset('cloudflare-ai-gateway')?.suggestedModel).toBeUndefined();
  });
});

describe('mergeModelLists', () => {
  it('puts live models first, newest first, then the fallback models the live list lacks', () => {
    const merged = mergeModelLists(
      [
        { id: 'old', createdAt: '2025-01-01T00:00:00Z' },
        { id: 'undated' },
        { id: 'new', createdAt: '2026-11-01T00:00:00Z' },
        { id: 'new' },
      ],
      [{ id: 'new' }, { id: 'builtin' }]
    );
    expect(merged.map((m) => `${m.source}:${m.model.id}`)).toEqual([
      'live:new',
      'live:old',
      'live:undated',
      'fallback:builtin',
    ]);
  });

  it('keeps the provider order among models without dates', () => {
    const merged = mergeModelLists([{ id: 'b' }, { id: 'a' }], []);
    expect(merged.map((m) => m.model.id)).toEqual(['b', 'a']);
  });
});
