import { describe, expect, it } from 'vitest';
import { MCP_LAYER_ERROR_CODES } from '../../mcp/errors.js';
import { MCP_REGISTRY } from '../../mcp/registry.js';
import { CLASSIFIED_CODES, classifyError } from '../classify.js';

describe('classifyError', () => {
  it.each(['contract_version_mismatch', 'SERVER_ERROR', 'UNCAUGHT_EXCEPTION', 'EXECUTOR_FAILED'])(
    '%s is a bug',
    (code) => {
      expect(classifyError(code)).toBe('bug');
    }
  );

  it.each([
    'NETWORK_ERROR',
    'EGRESS_UNREACHABLE',
    'TIMEOUT',
    'SSH_HANDSHAKE_TIMEOUT',
    'AUTH_REQUIRED',
    'SSH_AUTH_FAILED',
    'REDIACC_GRANT_EXPIRED',
    'LICENSE_REQUIRED',
    'AI_TASK_LIMIT',
    'FEEDBACK_DAILY_LIMIT',
    'VALIDATION_ERROR',
  ])('%s is not a bug', (code) => {
    expect(classifyError(code)).toBe('not-bug');
  });

  it('answers unknown for an unlisted code, empty and inherited names included', () => {
    expect(classifyError('SOMETHING_NEW')).toBe('unknown');
    expect(classifyError('')).toBe('unknown');
    expect(classifyError('constructor')).toBe('unknown');
    expect(classifyError('timeout')).toBe('unknown');
  });

  it('classifies every code in the generated registry and the MCP layer', () => {
    expect(registryCodes().length).toBeGreaterThan(0);
    expect(unclassified(registryCodes(), CLASSIFIED_CODES, classifyError)).toEqual([]);
  });

  it('holds no stale entry for a code that left the registry', () => {
    expect(stale(registryCodes(), CLASSIFIED_CODES)).toEqual([]);
  });

  it('control: a code planted in only one table fails the comparison', () => {
    expect(
      unclassified([...registryCodes(), 'PLANTED_REGISTRY_ONLY'], CLASSIFIED_CODES, classifyError)
    ).toEqual(['PLANTED_REGISTRY_ONLY']);
    const listedButUnknown = (code: string) =>
      code === 'TIMEOUT' ? 'unknown' : classifyError(code);
    expect(unclassified(registryCodes(), CLASSIFIED_CODES, listedButUnknown)).toEqual(['TIMEOUT']);
    expect(stale(registryCodes(), [...CLASSIFIED_CODES, 'PLANTED_CLASSIFIER_ONLY'])).toEqual([
      'PLANTED_CLASSIFIER_ONLY',
    ]);
  });
});

/** Every code the registry emits: the contract family and the MCP-layer family. */
function registryCodes(): string[] {
  return [...MCP_REGISTRY.contractErrorCodes, ...MCP_LAYER_ERROR_CODES];
}

function unclassified(
  emitted: readonly string[],
  classified: readonly string[],
  classify: (code: string) => string
): string[] {
  const known = new Set(classified);
  return emitted.filter((code) => !known.has(code) || classify(code) === 'unknown');
}

/** Classifier entries absent from the registry; `contract_version_mismatch` is the one lower-case wire code the classifier owns beyond it. */
function stale(emitted: readonly string[], classified: readonly string[]): string[] {
  const known = new Set<string>([...emitted, 'contract_version_mismatch']);
  return classified.filter((code) => !known.has(code));
}
