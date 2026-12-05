import { describe, expect, it } from 'vitest';
import { anonymizeArgs, anonymizeObject, isSensitiveKey } from '../utils.js';

describe('isSensitiveKey', () => {
  it('keeps redacting real secret keys', () => {
    for (const key of [
      'password',
      'passwd',
      'masterPassword',
      'token',
      'accessToken',
      'access_token',
      'csrftoken',
      'x-api-key',
      'apiKey',
      'apikey',
      'API_KEY',
      'APIKey',
      'client_secret',
      'clientSecret',
      'authorization',
      'Authorization',
      'cookie',
      'set-cookie',
      'private_key',
      'privateKey',
      'vault',
      'vaultContent',
      'queueVault',
      'credentials',
      'tokens',
      'masterkey',
      'sshkey',
      'encryptionkey',
      'signingkey',
      'passwordhash',
    ]) {
      expect(isSensitiveKey(key), key).toBe(true);
    }
  });

  it('does not redact counters and sizes beside a secret word', () => {
    for (const key of [
      'token_count',
      'tokens_used',
      'max_tokens',
      'maxTokens',
      'min_token_length',
      'key_size',
      'secretTotal',
    ]) {
      expect(isSensitiveKey(key), key).toBe(false);
    }
  });

  it('does not redact words that merely contain a secret word', () => {
    for (const key of ['monkey', 'keyboard', 'hotkey_map', 'name', 'duration']) {
      expect(isSensitiveKey(key), key).toBe(false);
    }
  });

  it('flows through the anonymizers', () => {
    expect(anonymizeObject({ token_count: 5, api_key: 'x', nested: { max_tokens: 9 } })).toEqual({
      token_count: 5,
      api_key: '[REDACTED]',
      nested: { max_tokens: 9 },
    });
    expect(anonymizeArgs(['--token', 'abc', '--max_tokens', '5'])).toEqual([
      '[REDACTED]',
      '[REDACTED]',
      '--max_tokens',
      '5',
    ]);
  });
});
