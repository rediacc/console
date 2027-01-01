/**
 * Platform-agnostic telemetry utilities.
 * Used by both web and CLI for consistent telemetry handling.
 */

/**
 * Generate a unique session ID for telemetry attribution.
 * Format: session_{timestamp}_{random}
 */
export function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Extract the API endpoint/procedure name from a URL.
 * Handles the StoredProcedure URL pattern: /api/StoredProcedure/{procedureName}
 */
export function extractApiEndpoint(url: string): string {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split('/').filter(Boolean);
    if (pathParts.length >= 2 && pathParts[0] === 'api' && pathParts[1] === 'StoredProcedure') {
      return pathParts[2] || 'unknown';
    }
    return pathParts.join('/') || 'unknown';
  } catch {
    // Handle relative URLs or invalid URLs
    const parts = url.split('/').filter(Boolean);
    if (parts.length >= 2 && parts[0] === 'api' && parts[1] === 'StoredProcedure') {
      return parts[2] || 'unknown';
    }
    return 'unknown';
  }
}

/**
 * Anonymize an email address by hiding the local part.
 * Example: "john.doe@example.com" -> "***@example.com"
 */
export function anonymizeEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[1]) {
    return '[INVALID_EMAIL]';
  }
  return `***@${parts[1]}`;
}

/** A secret word standing alone (or plural): "key" must not match "monkey" or "keyboard". */
const SECRET_WORDS = new Set([
  'key',
  'vault',
  'vaultcontent',
  'queuevault',
  'cookie',
  'authorization',
  'credential',
  'passphrase',
  'pwd',
]);

/** A stem that marks a secret anywhere inside a joined word ("csrftoken", "passwordhash", "xapikey"). */
const SECRET_STEMS = [
  'password',
  'passwd',
  'token',
  'secret',
  'credential',
  'cookie',
  'authorization',
  'apikey',
  'privatekey',
  'secretkey',
  'accesskey',
  'vault',
] as const;

/** "key" closing a joined word ("masterkey", "sshkey", "signingkey") is a secret, bar these ordinary words. */
const NON_SECRET_KEY_WORDS = new Set([
  'monkey',
  'donkey',
  'turkey',
  'hockey',
  'jockey',
  'whiskey',
  'hotkey',
]);

/** A counting word beside a secret word says the value measures a secret, it is not one. */
const COUNTING_WORDS = new Set(['count', 'length', 'size', 'total', 'used', 'max', 'min']);

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
}

/**
 * Check if a key names a secret. The key is judged by its words (split on _ - . and camelCase), so
 * "api_key", "x-api-key" and "clientSecret" redact while "token_count" and "max_tokens" do not.
 */
export function isSensitiveKey(key: string): boolean {
  if (keyWords(key).some((w) => COUNTING_WORDS.has(w))) {
    return false;
  }
  return namesSecret(key);
}

/**
 * Like isSensitiveKey but blind to counting words: "api_key_size" names a secret word. A caller that
 * can see the value uses it for a non-numeric value, where the counting word proves nothing.
 */
export function namesSecret(key: string): boolean {
  const words = keyWords(key);
  return words.some(
    (w) =>
      SECRET_WORDS.has(w) ||
      SECRET_STEMS.some((stem) => w.includes(stem)) ||
      (w.endsWith('key') && !NON_SECRET_KEY_WORDS.has(w))
  );
}

/**
 * Anonymize a single value based on its key and content.
 * - Sensitive keys are redacted entirely
 * - Email addresses are partially hidden
 * - Other values are returned unchanged
 */
export function anonymizeValue(key: string, value: unknown): unknown {
  // Always redact sensitive keys
  if (isSensitiveKey(key)) {
    return '[REDACTED]';
  }

  // Anonymize email addresses in string values
  if (typeof value === 'string' && value.includes('@') && value.includes('.')) {
    // Simple email pattern check
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailPattern.test(value)) {
      return anonymizeEmail(value);
    }
  }

  return value;
}

/**
 * Anonymize a nested object value
 */
function anonymizeNestedObject(key: string, value: object): unknown {
  if (isSensitiveKey(key)) {
    return '[REDACTED]';
  }
  return anonymizeObject(value as Record<string, unknown>);
}

/**
 * Anonymize an array value
 */
function anonymizeArrayValue(key: string, value: unknown[]): unknown {
  if (isSensitiveKey(key)) {
    return '[REDACTED]';
  }
  return value.map((item, index) => {
    if (typeof item === 'object' && item !== null) {
      return anonymizeObject(item as Record<string, unknown>);
    }
    return anonymizeValue(`${key}[${index}]`, item);
  });
}

/**
 * Recursively anonymize an object, redacting sensitive keys and emails.
 * Returns a new object with anonymized values.
 */
export function anonymizeObject(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) {
      result[key] = value;
    } else if (Array.isArray(value)) {
      result[key] = anonymizeArrayValue(key, value);
    } else if (typeof value === 'object') {
      result[key] = anonymizeNestedObject(key, value);
    } else {
      result[key] = anonymizeValue(key, value);
    }
  }

  return result;
}

/**
 * Enrich telemetry attributes with common fields.
 */
export function enrichAttributes(
  base: Record<string, unknown>,
  context?: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...base,
    'event.timestamp': Date.now(),
    ...context,
  };
}
