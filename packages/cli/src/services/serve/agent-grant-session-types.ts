/**
 * The value shapes of the executor's agent-grant sessions: the errors a session throws, the scope the
 * account answers, the handle a call receives, and the record one live session keeps (see agent-grant-session.ts).
 */

import type { StepKey } from '@rediacc/shared/advisory';
import type { AgentGrantDeletes, PolicyKey, SliceKeys } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import type { PolicyHighWater } from '../config/policy-record.js';
import type { AgentGrantOverrides } from './policy.js';
import type { SessionPrincipal } from './sessions.js';
import type { StartedJobs } from './started-jobs.js';

/** The grant's scope as the account answers it (`scope_json`): the read-only flag and the three allowlists. */
export interface AgentGrantScopeAnswer {
  readOnly: boolean;
  tools?: string[];
  machines?: string[];
  repos?: string[];
}

/** The account refused to open the grant (revoked, expired, wrong tag, or a membership that ended). Nothing says which. */
export class AgentSessionRefused extends Error {
  constructor(message = 'This agent grant cannot be opened.') {
    super(message);
    this.name = 'AgentSessionRefused';
  }
}

/** The account server could not answer (network, 5xx, 429, or a malformed answer): the grant is not judged. */
export class AgentSessionUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentSessionUnavailable';
  }
}

/** What one live session exposes to a call: its principal, scope, overrides and the config at its current version. */
export interface AgentGrantHandle {
  grantId: string;
  principal: SessionPrincipal;
  scope: AgentGrantScopeAnswer;
  overrides: AgentGrantOverrides;
  config: RdcConfig;
  /** The jobs that calls of this connection handed back. */
  startedJobs?: StartedJobs;
}

/** One decrypted document of a session and the effective policy its records give. */
export interface OpenedDocument {
  config: RdcConfig;
  effective: EffectivePolicy;
}

export interface SessionRecord {
  grantId: string;
  authTagHash: string;
  storeId: string;
  configId: string;
  teamId: string | null;
  /** The grant's leaf keys: the leaves its scope covers, and no others. */
  slice: SliceKeys;
  /** The config version the slice was cut from; the base of the write intents a call returns. */
  baseVersion: number;
  /** The content-key version the slice was cut under; part of every intent seal's binding. */
  configKeyVersion: number;
  /** The key a call's write intents are sealed under (agent-intents.ts), when the grant's slice carries one. */
  intentKey: Uint8Array | undefined;
  /** The config's step key, with which a command put to the grant's person is fingerprinted; absent in an older grant. */
  stepKey: StepKey | undefined;
  /** The passkey its person may sign a delete with, and the connection's name; absent without the tick. */
  deletes: AgentGrantDeletes | undefined;
  /** The chain's newest token; the store rotates it on every request. */
  token: string;
  expiresAtMs: number;
  overrides: AgentGrantOverrides;
  scope: AgentGrantScopeAnswer;
  /** The principal the grant runs as: its user's role, email and team, from the open. */
  principal: SessionPrincipal;
  /** `pointerKey` of a policy record's config -> the policy key the slice carries for that pointer. */
  policyKeys: Map<string, PolicyKey>;
  /** Config version -> the config decrypted at it and its effective policy; only the newest is kept. */
  documents: Map<string, OpenedDocument>;
  /** The copy the newest call was handed, for the loader (`currentConfig`). */
  live: RdcConfig | undefined;
  startedJobs: StartedJobs;
  /** The version `documents` last held, for the one-entry eviction. */
  current: { version: number; key: string } | undefined;
  /** Requests of this session run one at a time, so the token never has two holders. */
  tail: Promise<unknown>;
}

export interface AgentGrantSessionsOptions {
  /** Account server base URL, e.g. https://eu.rediacc.cloud */
  accountUrl: string;
  /** The executor's own account token. Must carry proxy:exec. */
  executorToken: string;
  /** The org this executor is pinned to; the principal of every grant session carries it. */
  orgId: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** High-water marks of the policy records read; RAM for the container's life by default. */
  policyHighWater?: PolicyHighWater;
}
