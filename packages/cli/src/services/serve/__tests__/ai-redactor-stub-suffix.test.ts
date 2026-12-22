import { describe, expect, it } from 'vitest';
import { redactCloneForTransmission } from '../../../schema/fingerprint.js';
import { shapeOutput } from '../../ai/tool-results.js';
import { createSessionRedactor } from '../ai-redactor.js';

// FD4 (PLAN-fu-foundation.md): a redaction stub's 8-hex suffix is a stable digest of the secret, so nothing a model reads may carry it. The session redactor is the one pass every model-bound text takes (MCP tool results, AI chat tool results, resumed turns, the profile net), so the suffix is stripped there. All values are synthetic.

const SUFFIXED = '<redacted:secret>:dead1234';
const BARE = '<redacted:secret>';

describe('the session redactor strips the stub fingerprint suffix', () => {
  const session = createSessionRedactor();

  it('redact', () => {
    const out = session.redact(`token ${SUFFIXED} end`);
    expect(out).toContain(BARE);
    expect(out).not.toMatch(/:[0-9a-f]{8}/);
  });

  it('redactWithSpans and redactKnown', () => {
    expect(session.redactWithSpans(`a ${SUFFIXED}`).text).not.toContain('dead1234');
    expect(session.redactKnown(`a ${SUFFIXED}`).text).not.toContain('dead1234');
  });

  it('scrub walks nested values', () => {
    const out = session.scrub({ a: [SUFFIXED], b: { c: `x ${SUFFIXED}` } });
    expect(JSON.stringify(out)).not.toContain('dead1234');
    expect(JSON.stringify(out)).toContain(BARE);
  });

  it('a hex word that is not a stub suffix is kept', () => {
    expect(session.redact('commit:dead1234 and <redacted:secret>:dead12345x')).toContain(
      'commit:dead1234'
    );
  });

  it('the view a model reads from a printed config dump carries no suffix', () => {
    const shaped = shapeOutput(`{"credentials":{"cfDnsApiToken":"${SUFFIXED}"}}`, {
      tool: 'config_show',
      input: {},
      status: 'ok',
      redactor: session,
    });
    expect(shaped.output).toContain(BARE);
    expect(shaped.output).not.toContain('dead1234');
  });
});

describe('redactCloneForTransmission', () => {
  it('writes stubs with no suffix', () => {
    const out = redactCloneForTransmission({
      schemaVersion: 3,
      credentials: { cfDnsApiToken: 'SYNTHETIC-cf-dns-token-0000000000000000' },
    });
    expect(JSON.stringify(out)).toContain('<redacted:');
    expect(JSON.stringify(out)).not.toMatch(/<redacted:[^>]+>:[0-9a-f]{8}/);
  });
});
