/**
 * Shared telemetry module.
 * Provides types and utilities for consistent telemetry across web and CLI.
 */

export { TELEMETRY_ATTRIBUTES, TELEMETRY_SUBSCRIPTION_SOURCES } from './attributes.js';
export { errorToAttributes } from './error-attributes.js';
// Types
export type {
  TelemetryConfig,
  TelemetryContext,
  TelemetryMetric,
  UserContext,
} from './types.js';

// Utilities
export {
  anonymizeEmail,
  anonymizeObject,
  anonymizeValue,
  enrichAttributes,
  extractApiEndpoint,
  generateSessionId,
  isSensitiveKey,
} from './utils.js';
