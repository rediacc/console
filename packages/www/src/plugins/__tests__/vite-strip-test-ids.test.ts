import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { selectedTestIds, stripTestIds } from '../vite-strip-test-ids';

const WWW = fileURLToPath(new URL('../..', import.meta.url));
const UI = fileURLToPath(new URL('../../../../../private/account/ui/src', import.meta.url));

describe('the test markers of the built site', () => {
  it('drops a fixed marker nothing selects by, and nothing else', () => {
    const kept = new Set(['ai-command']);
    expect(stripTestIds('<g data-testid="vault-cell" x={1} />', kept)).toBe('<g x={1} />');
    expect(stripTestIds('<g\n  data-testid="vault-cell"\n>a</g>', kept)).toBe('<g\n>a</g>');
    for (const same of [
      '<g data-testid="ai-command" />',
      // A prefix selector keeps what starts with it.
      '<g data-testid="ai-command-state" />',
      '<g data-testid={id} />',
      `el.querySelector('[data-testid="vault-cell"]')`,
      'const label = "data-testid=";',
    ])
      expect(stripTestIds(same, kept)).toBe(same);
  });

  it('keeps every marker the site styles or finds a part by', () => {
    const kept = selectedTestIds([WWW, UI]);
    // One of each reader: live.css, live-cards.css, HomeDifference.astro, chat-scroll.ts, QuestionChat.tsx.
    for (const id of [
      'ai-command-state',
      'ai-question-option',
      'vault-picture',
      'ai-run-card',
      'ai-question-other',
    ])
      expect(kept, id).toContain(id);
    expect(kept).not.toContain('vault-cell');
  });
});
