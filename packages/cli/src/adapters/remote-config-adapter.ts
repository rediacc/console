/**
 * Remote Config Adapter
 *
 * Handles transparent pull/push of encrypted config from the account server.
 * Implements the client side of the 3-layer encryption protocol:
 *   Layer 1 (SDK): Time-windowed server-derived key
 *   Layer 2 (CEK): Client-controlled key (passkey_secret + server_secret)
 *   Layer 3 (Org): Server-side (handled by server, transparent to this adapter)
 */

import {
  type ConfigBinding,
  configNameBlind,
  ENVELOPE_VERSION,
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  sealConfigLabel,
  selectiveDecrypt,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import {
  buildConfigPushPayload,
  ConfigPolicyFieldError,
  envelopeConfigKeyWrap,
  type PushPrior,
} from '@rediacc/shared/config-schema';
import { t } from '../i18n/index.js';
import {
  deviceHalfOf,
  deviceHalfSlotValue,
  dropPrfHalf,
  isDeviceHalfSlot,
  loadPrfHalf,
  storePrfHalf,
} from '../services/approval/device-half-store.js';
import { loadEffectivePolicy, parsePolicyRecordField } from '../services/config/policy-record.js';
import type { RdcConfig, RemoteConfig } from '../types/index.js';
import {
  getSecureStorage,
  type SecureStorage,
  type SyncReadableSecureStorage,
} from '../utils/secure-storage.js';
import { clearSealKeyCache, readCachedSecret } from './config-seal-key.js';
import {
  findUnreachable,
  RemoteConfigMovedError,
  RemoteConfigUndecryptableError,
  RemoteEnvelopeTooOldError,
  RemotePreconditionError,
  RemoteRollbackError,
  RemoteStaleSlotError,
  RemoteTokenExpiredError,
} from './remote-config-errors.js';
import { LeasedConfigFetch, type RemoteAdapterTransport } from './remote-config-fetch.js';
import { fetchPolicyRecord, policyHighWaterOf } from './remote-config-policy.js';
import { namePreconditionPaths } from './remote-config-push-names.js';
import {
  buildSyncRecord,
  classifyDecryptFailure,
  optionalFields,
  refuseRollback,
  unwrapDeviceCek,
} from './remote-config-support.js';
import type {
  PulledEnvelope,
  PullResult,
  PushOptions,
  PushResult,
  RemoteConfigEntry,
  RemotePolicyContext,
  RemoteVersionInfo,
  SessionMaterial,
} from './remote-config-types.js';
import type { RemoteTokenStorage, SyncRecord, TokenLease } from './remote-token-storage.js';

export {
  findUnreachable,
  isNetworkError,
  RemoteAuthError,
  RemoteConfigExistsForTeamError,
  RemoteConfigMovedError,
  RemoteConfigNameTakenError,
  RemoteConfigUndecryptableError,
  RemoteEnvelopeTooOldError,
  RemotePasskeySecretMissingError,
  RemotePreconditionError,
  RemoteRollbackError,
  RemoteStaleSlotError,
  RemoteTeamForbiddenError,
  RemoteTokenExpiredError,
  RemoteTokenIpMismatchError,
  RemoteUnreachableError,
  RemoteVersionConflictError,
  RemoteWriteFailedClosedError,
} from './remote-config-errors.js';
export type { RemoteAdapterTransport } from './remote-config-fetch.js';

import { sessionApprovalTapOf, sessionPrincipalOf } from './remote-config-session.js';

export {
  sessionApprovalTapOf,
  sessionPrincipalOf,
} from './remote-config-session.js';
export type {
  PullResult,
  PushOptions,
  PushResult,
  RemoteConfigEntry,
  RemotePolicyContext,
  RemoteVersionInfo,
  SessionPrincipal,
} from './remote-config-types.js';

/** True for the storage `getSecureStorage()` hands out (the only one that also reads synchronously); false for an injected one. */
function isProcessStorage(storage: SecureStorage): storage is SyncReadableSecureStorage {
  return typeof (storage as Partial<SyncReadableSecureStorage>).getSync === 'function';
}

/** A gated command asked for the config key with no fresh PRF half held: fail closed, a tap on the approve page refreshes it. */
export class RemotePrfRequiredError extends Error {
  constructor(readonly configName: string) {
    super(`A passkey approval is required to open the key for config "${configName}"`);
    this.name = 'RemotePrfRequiredError';
  }
}

/**
 * Hold a PRF half for the elevation window, in the secure storage beside the device half it joins
 * (services/approval/device-half-store.ts), so every rdc process of this device opens the config key with it
 * until the window ends. A non-positive window holds nothing, and so does a slot that is not a device half (an
 * unsplit enrollment needs no PRF half). The decoded bytes are zeroed once stored.
 */
export async function holdPrfHalf(
  storageKeyId: string,
  prfHalfBase64: string,
  windowMs: number,
  now: number = Date.now(),
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  const device = deviceHalfOf(await storage.get(storageKeyId));
  if (!device) {
    await dropPrfHalf(storage, storageKeyId);
    return;
  }
  const half = fromBase64(prfHalfBase64);
  try {
    await storePrfHalf(storage, storageKeyId, device, half, windowMs, now);
  } finally {
    half.fill(0);
    device.fill(0);
  }
}

/** Drop the held PRF half (window end, sign-out, re-enrollment), for every process of this device. */
export function clearPrfHalf(
  storageKeyId: string,
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  return dropPrfHalf(storage, storageKeyId);
}

export { deviceHalfSlotValue, isDeviceHalfSlot };

/**
 * The slot secret a keyring value opens the config key with. A whole slot secret (unsplit enrollment)
 * stands as it is. A device half is joined with the PRF half held for the current window, read from
 * `storage` uncached so a window another process opened or closed is seen, and with none held (never
 * refreshed, the window ended, or an entry that does not open under this device half) the call fails
 * closed: the device half alone is never a slot secret.
 */
async function slotSecretOf(
  value: string | null,
  storage: SecureStorage,
  storageKeyId: string,
  configName: string,
  now: number
): Promise<string | null> {
  const device = deviceHalfOf(value);
  if (!device) return value;
  let prf: Uint8Array | undefined;
  try {
    prf = await loadPrfHalf(storage, storageKeyId, device, now);
    if (!prf) throw new RemotePrfRequiredError(configName);
    const joined = new Uint8Array(device.byteLength + prf.byteLength);
    joined.set(device, 0);
    joined.set(prf, device.byteLength);
    try {
      return toBase64(joined);
    } finally {
      joined.fill(0);
    }
  } finally {
    prf?.fill(0);
    device.fill(0);
  }
}

/** A list entry with the display name of whoever pushed its current version (null when unknown). */
export type RemoteConfigHead = RemoteConfigEntry & {
  updatedBy?: string | null;
};

// ─── Adapter ────────────────────────────────────────────────────────────

export class RemoteConfigAdapter {
  private readonly http: LeasedConfigFetch;

  constructor(
    private readonly remote: RemoteConfig,
    private readonly configName: string,
    private readonly tokenStorage: RemoteTokenStorage,
    private readonly secureStorage: SecureStorage,
    private readonly transport?: RemoteAdapterTransport
  ) {
    this.http = new LeasedConfigFetch(remote, configName, transport);
  }

  /** A token lease whose writes seal the token file under this config's slot secret (D9). */
  private leased<T>(fn: (lease: TokenLease) => Promise<T>): Promise<T> {
    return this.tokenStorage.withLease(this.configName, fn, {
      slotKeyId: this.remote.storageKeyId,
    });
  }

  /**
   * Pull the latest config from the remote server: ONE request, under the token lease. The pull
   * response carries `server_secret`, so `/session` is not asked first (F8: every extra request
   * spends a token use).
   */
  pull(): Promise<PullResult> {
    return this.leased((lease) => this.pullLeased(lease));
  }

  private async pullLeased(lease: TokenLease): Promise<PullResult> {
    this.requireToken(lease);

    const pulled = await this.fetch<PulledEnvelope>(lease, this.configPath());
    const result = await this.open(lease, pulled.data);
    if ('policy' in pulled.data) result.policy = parsePolicyRecordField(pulled.data.policy);
    const { envelope } = pulled.data;

    const seen = this.syncRecord(lease);
    refuseRollback(this.remote.configId, this.configName, seen, envelope);
    // The blob opened under this device's CEK, so the store's generation is the one that CEK belongs to.
    await lease.recordSync(
      buildSyncRecord(
        this.bindingKey(),
        envelope,
        Math.max(seen?.highWater ?? 0, envelope.version),
        pulled.data.cekGeneration ?? seen?.cekGeneration,
        seen
      )
    );
    return result;
  }

  /**
   * The generation this device's CEK belongs to: recorded when a blob opened under it, else the
   * store's from `/session`. The content key is wrapped under it, and the server refuses the push
   * when the store has rotated past it (409 `stale_cek_generation`, raised as RemoteStaleSlotError).
   * Neither known is refused here, never guessed.
   */
  private sealedGeneration(lease: TokenLease, session: SessionMaterial): number {
    const generation = this.syncRecord(lease)?.cekGeneration ?? session.cekGeneration;
    if (generation === undefined) {
      throw new Error(
        `Config "${this.configName}" cannot be pushed: neither this device nor the server named the CEK generation its key belongs to. Pull the config, then push again.`
      );
    }
    return generation;
  }

  /**
   * Read one archived version of the config (T16: `GET /configs/:id/versions/:v`), decrypted under
   * the same binding as a pull. An archive is old by definition, so the high-water mark neither
   * refuses it nor moves; a restore republishes it as a NEW version through `push`.
   */
  pullVersion(version: number): Promise<PullResult> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const path = `/account/api/v1/configs/${this.remote.configId}/versions/${version}${
        this.remote.teamId ? `?teamId=${this.remote.teamId}` : ''
      }`;
      const pulled = await this.fetch<PulledEnvelope>(lease, path);
      // An archived version sealed before v5 stays unreadable: the re-seal `vault enable` runs replaces only the current copy.
      const result = await this.open(lease, pulled.data).catch((error: unknown) => {
        if (!(error instanceof RemoteEnvelopeTooOldError)) throw error;
        throw new RemoteConfigUndecryptableError(
          t('commands.vault.envelopeArchivedTooOld', {
            config: this.configName,
            version: String(version),
            envelope: String(error.envelopeVersion),
            current: ENVELOPE_VERSION,
          })
        );
      });
      if (result.version !== version) {
        throw new RemoteRollbackError(
          t('commands.vault.rollback', {
            configId: this.remote.configId,
            version: String(result.version),
            highWater: String(version),
          })
        );
      }
      return result;
    });
  }

  /**
   * The version history the server keeps of this config (`GET /configs/:id/versions`, newest
   * first): the versions a restore can bring back. The current version is not among them.
   */
  listVersions(): Promise<RemoteVersionInfo[]> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const path = `/account/api/v1/configs/${this.remote.configId}/versions${
        this.remote.teamId ? `?teamId=${this.remote.teamId}` : ''
      }`;
      // The server's `createdAt` is the archive row's: the moment the next push replaced that version.
      const listed = await this.fetch<{
        versions?: { version: number; createdAt: string; sdkEpoch: number }[];
      }>(lease, path);
      return (listed.data.versions ?? []).map(({ version, createdAt, sdkEpoch }) => ({
        version,
        archivedAt: createdAt,
        sdkEpoch,
      }));
    });
  }

  /**
   * The configs of this store visible to this device (GET /configs): what `vault enable`
   * offers to attach to. Needs no configId, so a pointer that has not chosen one can call it.
   */
  listConfigs(): Promise<RemoteConfigHead[]> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const listed = await this.fetch<{ configs?: RemoteConfigHead[] }>(
        lease,
        '/account/api/v1/configs'
      );
      return listed.data.configs ?? [];
    });
  }

  /**
   * What a local run of this config is judged with (agent/plans/PLAN-rmcp-decide.md D2), under one
   * token lease: `/session` names the token's member (org role and email) and yields the CEK, then
   * the effective policy (PLAN-rmcp-policy-record.md Design 5) is read through
   * `GET /configs/:id/policy`, the config's own record and the org-level config's record when this
   * config belongs to a team, both opened under that CEK and held against the policy high-water
   * marks in the token file. Never reads a `policy` field of the config document.
   *
   * Each context opened is kept in the token file's sync record. When the server is unreachable
   * (RemoteUnreachableError anywhere in the cause chain) the kept one is returned, so a read the
   * offline cache serves is judged as the same member it was online; with none kept, the
   * unreachable error propagates and the run is refused.
   *
   * @throws Error when the session names no valid org role: the caller is never guessed to be an owner
   */
  policyContext(): Promise<RemotePolicyContext> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      let context: RemotePolicyContext;
      try {
        context = await this.openPolicyContext(lease);
      } catch (error) {
        const kept = findUnreachable(error) ? this.syncRecord(lease)?.policyContext : undefined;
        if (!kept) throw error;
        return kept;
      }
      const seen = this.syncRecord(lease);
      if (seen) await lease.recordSync({ ...seen, policyContext: context });
      return context;
    });
  }

  /**
   * The principal and effective policy the last opened session recorded in the token file's sync
   * record, read with no request and no token renewal; undefined when this device never opened a
   * session for this binding. The judge reads it for a workstation command whose session could not
   * be opened (command-policy.ts SESSION_OPTIONAL_COMMANDS).
   */
  cachedPolicyContext(): Promise<RemotePolicyContext | undefined> {
    return this.leased((lease) => Promise.resolve(this.syncRecord(lease)?.policyContext));
  }

  /** The online half of `policyContext`: the session's principal and the effective policy. */
  private async openPolicyContext(lease: TokenLease): Promise<RemotePolicyContext> {
    // The high-water marks live in the sync record a pull writes, so a device that never pulled pulls first.
    if (!this.syncRecord(lease)) await this.pullLeased(lease);
    const session = await this.fetchSession(lease);
    if (!session.principal) {
      throw new Error(
        `The config server named no org role for config "${this.configName}", so its policy cannot be judged.`
      );
    }
    const cek = await this.deriveCek(session.serverSecret, lease);
    const orgConfigId = this.remote.teamId
      ? ((
          await this.fetch<{ configs?: RemoteConfigEntry[] }>(lease, '/account/api/v1/configs')
        ).data.configs?.find((entry) => !entry.teamId)?.configId ?? null)
      : this.remote.configId;
    const policy = await loadEffectivePolicy({
      storeId: this.remote.storeId,
      config: {
        configId: this.remote.configId,
        teamId: this.remote.teamId ?? null,
      },
      orgConfigId,
      fetchRecord: (configId, teamId) =>
        fetchPolicyRecord((path) => this.fetch(lease, path), configId, teamId),
      key: cek,
      highWater: policyHighWaterOf(lease, this.configName, (l) => this.syncRecord(l)),
    });
    return {
      principal: session.principal,
      policy,
      ...(session.approvalTap ? { approvalTap: true } : {}),
    };
  }

  /** The pull path of this config (its team in the query when it has one). */
  private configPath(): string {
    return `/account/api/v1/configs/${this.remote.configId}${
      this.remote.teamId ? `?teamId=${this.remote.teamId}` : ''
    }`;
  }

  /** What this device expects every blob of its config to be sealed for: its own pointer. */
  private binding(): ConfigBinding {
    return {
      storeId: this.remote.storeId,
      configId: this.remote.configId,
      teamId: this.remote.teamId ?? null,
    };
  }

  private bindingKey(): string {
    return `${this.remote.storeId}/${this.remote.configId}/${this.remote.teamId ?? ''}`;
  }

  /** The lease's sync record when it is about this config (a re-pointed token file's is not). */
  private syncRecord(lease: TokenLease): SyncRecord | undefined {
    const record = lease.sync;
    return record?.binding === this.bindingKey() ? record : undefined;
  }

  /** Decrypt a pull-shaped response under this device's binding. */
  private async open(lease: TokenLease, data: PulledEnvelope): Promise<PullResult> {
    const cek = await this.deriveCek(fromBase64(data.server_secret), lease);

    // The session layer was sealed under the epoch the config was PUSHED in, and the pull response carries that epoch's key (configs.ts derives it from the stored sdkEpoch). The CURRENT epoch's key opened the blob only until the epoch window rolled over, then every pull failed as "the server session layer would not open it" (2026-09-25, right after the first remote enable).
    const sdkDerived = await importAesKey(fromBase64(data.sdk_derived));
    const { envelope } = data;
    const payload: EncryptedConfigPayload = {
      envelope: {
        envelopeVersion: envelope.envelopeVersion as typeof ENVELOPE_VERSION,
        id: envelope.configId,
        version: envelope.version,
        sdkEpoch: envelope.sdkEpoch,
        teamId: envelope.teamId ?? undefined,
        lastModified: envelope.lastModified,
        commitments: envelope.commitments,
        ...(envelopeConfigKeyWrap(envelope) ?? {}),
      },
      encryptedBlob: data.configData,
      hmac: data.hmac,
    };

    let decrypted: Awaited<ReturnType<typeof selectiveDecrypt>>;
    try {
      decrypted = await selectiveDecrypt(payload, cek, sdkDerived, this.binding());
    } catch (error) {
      const failure = classifyDecryptFailure(
        this.remote.storeId,
        error,
        this.remote.configId,
        this.configName,
        envelope.version
      );
      // An old envelope is not a key problem: the CEK was derived, so no stale-slot reading applies.
      if (failure instanceof RemoteEnvelopeTooOldError) throw failure;
      throw await this.staleOr(lease, failure, data.cekGeneration);
    }

    // Rebuild the RdcConfig from the decrypted blob through the ONE shared reconstruction. This used to be a hand-written copy that had to "mirror" fullConfigToRdcConfig exactly; keeping two copies in sync is precisely how the explicit-undefined trap (and later the dropped-secret bug) reached production, so there is now a single implementation and both the CLI pull and the CEK rotation go through it.
    return {
      config: fullConfigToRdcConfig(decrypted),
      version: envelope.version,
      sdkEpoch: envelope.sdkEpoch,
    };
  }

  /**
   * Push an updated config to the remote server: `/session` then PUT, under one token lease, the
   * PUT sending the token `/session` rotated to. The envelope is v5 (sealed leaf by leaf under keys
   * derived from the config's content key, AAD-bound to this device's pointer). What this device last
   * saw of the server copy (the token file's sync record) supplies the stored salt for tombstones and
   * the stored content-key wrap; see PushOptions.
   */
  push(config: RdcConfig, currentVersion: number, options: PushOptions = {}): Promise<PushResult> {
    // Before the lease and the first request: a remote config's policy is its own record, and a push that carries one is refused without spending a token.
    if (config.policy !== undefined) return Promise.reject(new ConfigPolicyFieldError());
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const session = await this.fetchSession(lease);
      const cek = await this.deriveCek(session.serverSecret, lease);
      const prior = this.pushPrior(lease, currentVersion, options.base);
      const sealedGeneration = this.sealedGeneration(lease, session);

      // Envelope + commitments + ciphertext are composed by the shared helper, so the CLI, the web console editor, and the CEK rotation flow all emit a byte-identical payload. Diverging here would fail the server precondition.
      const encrypted = await buildConfigPushPayload(config, {
        version: currentVersion + 1,
        sdkEpoch: session.sdkEpoch,
        sdkDerived: session.sdkDerived,
        cek,
        cekGeneration: sealedGeneration,
        storeId: this.remote.storeId,
        ...(this.remote.teamId ? { teamId: this.remote.teamId } : {}),
        ...(prior ? { prior } : {}),
      });

      const label =
        options.labelName === undefined
          ? {}
          : {
              labelSealed: await sealConfigLabel(
                cek,
                {
                  storeId: this.remote.storeId,
                  configId: this.remote.configId,
                  teamId: this.remote.teamId ?? null,
                },
                options.labelName
              ),
              nameBlind: await configNameBlind(cek, this.remote.teamId ?? null, options.labelName),
            };

      // Push to server (server adds Layer 3)
      const body = {
        ...label,
        teamId: this.remote.teamId,
        version: currentVersion + 1,
        encryptedBlob: encrypted.encryptedBlob,
        sdkEpoch: session.sdkEpoch,
        envelope: encrypted.envelope,
        ...optionalFields({
          restoredFromVersion: options.restoredFromVersion,
          cekGeneration: sealedGeneration,
        }),
      };
      const pushed = await this.fetch<{
        version: number;
        cekGeneration?: number;
      }>(lease, `/account/api/v1/configs/${this.remote.configId}`, {
        method: 'PUT',
        body,
      }).catch(async (error: unknown) => {
        if (!(error instanceof RemotePreconditionError)) throw error;
        throw await namePreconditionPaths(
          error,
          {
            cek,
            pushed: encrypted.envelope,
            binding: this.binding(),
            configId: this.remote.configId,
          },
          [config, options.base]
        );
      });

      await lease.recordSync(
        buildSyncRecord(
          this.bindingKey(),
          encrypted.envelope,
          pushed.data.version,
          sealedGeneration,
          this.syncRecord(lease)
        )
      );
      return { version: pushed.data.version };
    });
  }

  /**
   * What the server holds, as this device last saw it, when that is the version being replaced:
   * the stored envelope version, salt and content-key wrap, plus the document the edit came
   * from. Any other version
   * means this device has not seen the copy it overwrites; the push then goes without one (and a
   * version conflict or a precondition refusal follows).
   */
  private pushPrior(
    lease: TokenLease,
    currentVersion: number,
    base: RdcConfig | undefined
  ): PushPrior | undefined {
    const seen = this.syncRecord(lease);
    // A record kept across a re-enrollment may lack its salt until the next pull records it again.
    if (seen?.highWater !== currentVersion || seen.fckSalt === undefined) return undefined;
    // A record of an older envelope names a copy no client opens any more (clean break): no prior.
    if (seen.envelopeVersion !== ENVELOPE_VERSION) return undefined;
    return {
      envelopeVersion: ENVELOPE_VERSION,
      fckSalt: seen.fckSalt,
      ...(base ? { base } : {}),
      ...(seen.configKey ? { configKey: seen.configKey } : {}),
    };
  }

  /**
   * Test connectivity by calling the session endpoint.
   */
  async testConnection(): Promise<boolean> {
    try {
      await this.leased(async (lease) => {
        this.requireToken(lease);
        await this.fetchSession(lease);
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * The store's current CEK generation, from `/session` (T10). `rdc vault rotate-key` reads it before opening
   * the wizard and polls it afterwards, so the CLI learns the rotation finished from the server instead of asking.
   */
  storeGeneration(): Promise<number | undefined> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      return (await this.fetchSession(lease)).cekGeneration;
    });
  }

  // ─── Private Helpers ──────────────────────────────────────────────────

  /**
   * Unwrap this device's config key (CEK) from its enrollment, without pulling
   * the config. The `--proxy` client seals it to an executor's session key so
   * the executor can open the config for that session (ProxyClient.ensureSession).
   * Rotates the config token like any other request.
   */
  unwrapCek(): Promise<CryptoKey> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const session = await this.fetchSession(lease);
      return this.deriveCek(session.serverSecret, lease);
    });
  }

  /**
   * The content-key version of the config's newest copy, read from its envelope without opening it, so a split
   * enrollment checks its cached step key without the PRF half (services/approval/device-half-store.ts).
   * Undefined when the envelope names none. Spends one token use, like any request.
   */
  configKeyVersion(): Promise<number | undefined> {
    return this.leased(async (lease) => {
      this.requireToken(lease);
      const pulled = await this.fetch<PulledEnvelope>(lease, this.configPath());
      const version = pulled.data.envelope.configKeyVersion;
      return typeof version === 'number' && Number.isSafeInteger(version) && version >= 0
        ? version
        : undefined;
    });
  }

  /** Refuse an operation whose lease holds no token, before any request. */
  private requireToken(lease: TokenLease): void {
    if (!lease.token) {
      throw new RemoteTokenExpiredError(this.configName);
    }
  }

  /** Fetch session crypto material (server_secret, sdk_derived, sdkEpoch) and the token's member. */
  private async fetchSession(lease: TokenLease): Promise<SessionMaterial> {
    const resp = await this.fetch<{
      server_secret: string;
      sdk_derived: string;
      sdkEpoch: number;
      cekGeneration?: number;
      orgRole?: unknown;
      userEmail?: unknown;
      approvalTap?: unknown;
    }>(lease, '/account/api/v1/configs/session', { method: 'POST' });

    return {
      serverSecret: fromBase64(resp.data.server_secret),
      sdkDerived: await importAesKey(fromBase64(resp.data.sdk_derived)),
      sdkEpoch: resp.data.sdkEpoch,
      cekGeneration: resp.data.cekGeneration,
      principal: sessionPrincipalOf(resp.data.orgRole, resp.data.userEmail),
      approvalTap: sessionApprovalTapOf(resp.data.approvalTap),
    };
  }

  /**
   * A blob that will not open, diagnosed against the CEK generations (T10, F11): when the store's
   * generation (the response's own, else `/session`'s) is newer than the one this device recorded,
   * its key was rotated away and the error is RemoteStaleSlotError, the decrypt failure kept as its
   * cause. Otherwise, or when either generation is unknown, `failure` stands as it was classified.
   */
  private async staleOr(
    lease: TokenLease,
    failure: Error,
    storeGeneration: number | undefined
  ): Promise<Error> {
    const recorded = this.syncRecord(lease)?.cekGeneration;
    if (recorded === undefined || failure instanceof RemoteStaleSlotError) return failure;
    let current = storeGeneration;
    if (current === undefined) {
      try {
        current = (await this.fetchSession(lease)).cekGeneration;
      } catch {
        return failure;
      }
    }
    return current !== undefined && current > recorded
      ? new RemoteStaleSlotError({ cause: failure }, this.configName)
      : failure;
  }

  /** Whether this device enrolled the config (the marker beside its token file); true when that cannot be read, so the key-gone wording stands (RemotePasskeySecretMissingError). */
  private async enrolledHere(): Promise<boolean> {
    try {
      return await this.tokenStorage.enrolledHere(this.configName);
    } catch {
      return true;
    }
  }

  /**
   * Derive CEK from the slot secret + server_secret. The slot secret is the keyring value as it is
   * for an unsplit enrollment, and for a split one its device half joined with the PRF half held for
   * the window (slotSecretOf), failing closed with RemotePrfRequiredError when none is held, so every
   * opening of a split enrollment's key needs a refreshed PRF half. The process's own secure storage
   * (the one `getSecureStorage()` hands out, the only one that reads synchronously) is read through
   * the per-process cache of config-seal-key.ts, which the token file's seal shares, so one operation
   * reads the keyring value once (D9). A secret that fails to open the CEK is read again once,
   * uncached: another step of this process may have replaced it since it was cached (an absence is
   * never cached, so a missing secret needs no second read). An injected storage is read directly.
   * Key material is never logged.
   */
  private async deriveCek(serverSecret: Uint8Array, lease: TokenLease) {
    const { storageKeyId } = this.remote;
    const unwrap = async (value: string | null) =>
      unwrapDeviceCek(
        await slotSecretOf(value, this.secureStorage, storageKeyId, this.configName, Date.now()),
        serverSecret,
        lease.data?.wrappedCek,
        this.configName,
        () => this.enrolledHere()
      );
    if (!isProcessStorage(this.secureStorage)) {
      return unwrap(await this.secureStorage.get(storageKeyId));
    }
    try {
      return await unwrap(await readCachedSecret(storageKeyId));
    } catch (error) {
      if (!(error instanceof RemoteStaleSlotError)) throw error;
      clearSealKeyCache();
      return unwrap(await readCachedSecret(storageKeyId));
    }
  }

  private async fetch<T>(
    lease: TokenLease,
    path: string,
    options?: { method?: string; body?: unknown }
  ): Promise<{ data: T }> {
    try {
      return await this.http.fetch<T>(lease, path, options);
    } catch (error) {
      if (error instanceof RemoteConfigMovedError && error.repointed) {
        // A pointer that could not be written (write failure, no remote) is not reported as
        // re-pointed, and a write error never replaces the moved error.
        const applied = await this.repoint(error).catch(() => false);
        if (!applied) throw new RemoteConfigMovedError(error.moved, false, this.configName);
      }
      throw error;
    }
  }

  /**
   * Point this config's local pointer at the store the isolation ceremony moved it to (D6). Only
   * called for a device that holds a slot in that store: a pointer is never re-pointed to a store
   * the device cannot open.
   */
  private async repoint(moved: RemoteConfigMovedError): Promise<boolean> {
    const { storeId, teamId } = moved.moved;
    const { updateConfigAtPointer } = await import('../services/config/synced-write.js');
    let applied = false;
    await updateConfigAtPointer(this.configName, '/remote', (config) => {
      if (!config.remote) return config;
      applied = true;
      return {
        ...config,
        remote: { ...config.remote, storeId, teamId: teamId ?? undefined },
      };
    });
    return applied;
  }
}
