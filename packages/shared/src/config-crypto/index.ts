/**
 * Config Storage Encryption Library
 *
 * Triple-layer encryption for secure config storage:
 * Layer 1 (Inner — SDK):  Time-windowed server-controlled key
 * Layer 2 (Middle — CEK): Client-controlled key (split-key derivation)
 * Layer 3 (Outer — Org):  Server-side org passphrase
 *
 * Works on Node.js 22+, Cloudflare Workers, and browsers (Web Crypto API only).
 */

// AES-256-GCM primitives
export {
  aesDecrypt,
  aesDecryptFromString,
  aesEncrypt,
  aesEncryptToString,
  exportAesKey,
  fromBase64,
  generateAesKey,
  importAesKey,
  randomBytes,
  toBase64,
} from './aes.js';
// Agent grants: a bearer that unwraps the leaf keys of its scope (PLAN-rmcp-agent-grants.md Design 1, PLAN-config-unlock-security E7)
export type {
  AgentBearer,
  AgentGrantBinding,
  AgentGrantDeletes,
  AgentGrantSlice,
} from './agent-grant.js';
export {
  AGENT_BEARER_PREFIX,
  AGENT_GRANT_INFO,
  AGENT_GRANT_SECRET_BYTES,
  agentGrantHkdf,
  agentGrantSlotInfo,
  agentGrantWrapAad,
  deriveAgentGrantKey,
  deriveAgentGrantSlotKeyRaw,
  deriveAuthTag,
  formatAgentBearer,
  hashAuthTag,
  newAgentGrantSecret,
  parseAgentBearer,
  parseAgentGrantSlice,
  unwrapSliceForAgentGrant,
  wrapSliceForAgentGrant,
} from './agent-grant.js';
// Sealed config changes of an agent grant (PLAN-config-unlock-security E4, E7)
export type { AgentIntentBinding } from './agent-intents.js';
export {
  AGENT_INTENT_INFO,
  AGENT_INTENT_KEY_BYTES,
  agentIntentAad,
  agentIntentKeyPointer,
  deriveAgentIntentKey,
  openAgentIntents,
  parseAgentIntentKey,
  sealAgentIntents,
} from './agent-intents.js';
export type { CommitmentValueKind } from './canonical.js';
// Canonical serialization for field-commitment HMACs
export { canonicalize, valueKind } from './canonical.js';

// CEK management
export { cekUnwrap, cekWrap, deriveWrappingKey, generateCek, generateServerSecret } from './cek.js';
export type { CekCompanions } from './cek-companions.js';
export {
  attachCekCompanions,
  CekCompanionsMissingError,
  cekCompanions,
  cekIkmKey,
  cekMacKey,
  importCekCompanions,
  importNonExtractableCek,
} from './cek-companions.js';
export type { FieldCommitment, FieldCommitments } from './commitments.js';
// Field commitments (server-side precondition enforcement)
export {
  blindPointer,
  commitField,
  commitmentsDigest,
  computeCommitments,
  deriveFieldCommitmentKey,
  derivePointerBlindingKey,
  generateFckSalt,
  verifyCommitment,
} from './commitments.js';
// Keys a person compared, and the codes they compare (Design C1)
export {
  ComparedMemberKey,
  codeMatches,
  comparedSpki,
  compareMemberKey,
  ownMemberCode,
  ownMemberKey,
  vaultCode,
} from './compared-key.js';
// Per-config content keys (envelope v4, D56)
export type { ConfigContentKey, ConfigKeyBinding } from './config-key.js';
export {
  configKeyWrapAad,
  generateConfigKey,
  unwrapConfigKey,
  wrapConfigKey,
} from './config-key.js';
// Encrypted config names and blinded uniqueness (PLAN-config-modes D4)
export type { ConfigLabelBinding } from './config-label.js';
export {
  CONFIG_NAME_MAX_LENGTH,
  ConfigLabelError,
  configLabelAad,
  configNameBlind,
  normaliseConfigName,
  openConfigLabel,
  sealConfigLabel,
} from './config-label.js';
// Constants
export {
  ENVELOPE_FIELDS,
  ENVELOPE_VERSION,
  HKDF_INFO,
  HMAC_ALGORITHM,
  PRF_EVAL_SALT_VALUE,
  prfEvalSalt,
  SDK_WINDOW_SECONDS,
} from './constants.js';
// Typed failures of opening a pulled config
export { ConfigEnvelopeTooNewError, ConfigIntegrityError } from './errors.js';
// Approvals under sealing (Design E3)
export type {
  ApprovalAttestationClaims,
  RunAdmission,
  RunAdmissionClaims,
} from './exec-approval.js';
export {
  APPROVAL_ATTESTATION_TTL_MS,
  APPROVAL_NONCE_BYTES,
  approvalChallenge,
  newApprovalNonce,
  RUN_ADMISSIONS,
  signApprovalAttestation,
  signRunAdmission,
  verifyApprovalAttestation,
  verifyRunAdmission,
  verifySealedApproval,
} from './exec-approval.js';
// Sealed exec channel (PLAN-config-unlock-security Design E2-E3)
export type {
  ExecChannelContext,
  ExecChannelErrorCode,
  ExecChannelKeys,
  ExecDirection,
  ExecRequestFrame,
  ExecResponseFrame,
} from './exec-channel.js';
export {
  APPROVAL_ATTESTATION_HEADER,
  deriveExecChannelKeys,
  EXEC_CHANNEL_VERSION,
  ExecChannelClient,
  ExecChannelError,
  ExecChannelExecutor,
  ExecResponseReader,
  fromBase64Url,
  parseRequestFrame,
  parseResponseFrame,
  RUN_ADMISSION_HEADER,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  SEALED_RESPONSE_CONTENT_TYPE,
  toBase64Url,
} from './exec-channel.js';
// The HTTP form of the sealed exec channel
export type {
  SealedApproval,
  SealedPass,
  SealedRequestPayload,
  SealedResponseHead,
} from './exec-transport.js';
export {
  decodeFrameHeader,
  encodeFrameHeader,
  encodeJson,
  openResponseStream,
  parseSealedRequestPayload,
  sealRequest,
  sealResponseStream,
} from './exec-transport.js';
// Company executor certificates: a regional root vouches for a company's executor key on its hosts
export type {
  ExecutorCertClaims,
  ExecutorCertErrorCode,
  ExecutorCertSigner,
  ExpectedCert,
  SignedExecutorCert,
} from './executor-cert.js';
export {
  decodeExecutorCertHeader,
  EXECUTOR_CERT_CLOCK_SKEW_MS,
  EXECUTOR_CERT_HEADER,
  EXECUTOR_CERT_MAX_HOSTS,
  EXECUTOR_CERT_RENEW_BELOW_MS,
  EXECUTOR_CERT_VALIDITY_MS,
  ExecutorCertError,
  encodeExecutorCertHeader,
  executorCertPayload,
  isCertifiableHost,
  isEd25519Spki,
  isSignedExecutorCert,
  loadExecutorCertSigner,
  normalizeExecutorHost,
  parseExecutorCertClaims,
  verifyExecutorCert,
} from './executor-cert.js';
// Executor encryption key: the X25519 key unattended slices are sealed to, signed by the identity key
export type { ExecutorEncryptionKeyPair } from './executor-enc-derive.js';
export {
  deriveExecutorEncryptionKey,
  isX25519Spki,
  x25519SpkiOf,
} from './executor-enc-derive.js';
export type {
  ExecutorEncryptionKeyClaims,
  VerifiedExecutorEncryptionKey,
} from './executor-enc-key.js';
export {
  EXECUTOR_ENC_KEY_DOMAIN,
  signExecutorEncryptionKey,
  verifyExecutorEncryptionKey,
} from './executor-enc-key.js';
// Executor identity: the signed session offer a client verifies before sealing a CEK
export type {
  ExecutorIdentity,
  ExecutorIdentityErrorCode,
  ExecutorSessionClaims,
  ExpectedSession,
  OfferCertificate,
  SignedSessionOffer,
  VerifiedExecutorSigner,
  VerifiedSessionOffer,
} from './executor-identity.js';
export {
  ExecutorIdentityError,
  type ExecutorWay,
  executorKeyFingerprint,
  executorSessionBinding,
  executorTargetForHost,
  executorWayOf,
  loadExecutorIdentity,
  SESSION_OFFER_CLOCK_SKEW_MS,
  SESSION_OFFER_TTL_MS,
  verifyExecutorSessionOffer,
  verifyExecutorSigned,
} from './executor-identity.js';
export type { ExecutorCertRoot, ExecutorIdentityKey } from './executor-identity-keys.js';
export {
  EXECUTOR_CERT_ROOTS,
  EXECUTOR_COMPANY_KEY_ID,
  EXECUTOR_COMPANY_TARGET,
  EXECUTOR_DEV_TARGET,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  EXECUTOR_IDENTITY_KEYS,
  EXECUTOR_REVOKED_COMPANY_KEYS,
} from './executor-identity-keys.js';
// X25519 CEK handoff
export {
  cekHandoffDecrypt,
  cekHandoffEncrypt,
  execChannelGrantDecrypt,
  execChannelGrantEncrypt,
  HANDOFF_BOUND_VERSION,
  HANDOFF_CHANNEL_VERSION,
  HANDOFF_UNBOUND_VERSION,
  HandoffBindingError,
  handoffKeyHash,
  handoffPairingCode,
  handoffPollVerifier,
} from './handoff.js';
// HKDF key derivation
export { hkdfDeriveKey, hkdfDeriveRaw, hkdfDeriveRawFromKey } from './hkdf.js';
// HMAC tamper detection
export { hmacCompute, hmacVerify } from './hmac.js';
export {
  type KeyChangePart,
  type KeyChangePartRef,
  keyChangePartDigest,
  keyChangePartsTarget,
} from './key-change-parts.js';
// Triple-layer encryption
export { configDecrypt, configEncrypt, orgDecrypt, orgEncrypt } from './layers.js';
// Per-leaf keys and slices (envelope v5, Design E4-E5)
export type { Leaf, LeafKeyBinding, SliceKeys } from './leaf-keys.js';
export {
  cutSliceKeys,
  deriveLeafIdKey,
  deriveLeafKey,
  deriveLeafKeyBytes,
  joinLeaves,
  leafId,
  leafPointer,
  leafSegments,
  MANIFEST_POINTER,
  parseSliceKeys,
  splitLeaves,
} from './leaf-keys.js';
// Member keys: per-member X25519 pairs wrapped under the member's slots, CEK seals, codes (Design C1)
export type {
  CekSealContext,
  MemberKeyPair,
  MemberKeyWrapContext,
} from './member-key.js';
export {
  CEK_SEAL_BINDING,
  cekSealBinding,
  generateMemberKeyPair,
  importMemberPublicKey,
  MEMBER_KEY_WRAP_INFO,
  MemberKeySlotRefError,
  memberKeySlotRef,
  memberKeyWrapAad,
  openCekSeal,
  sealCekToMember,
  unwrapMemberPrivateKey,
  wrapMemberPrivateKey,
} from './member-key.js';
// Policy record (its own record under the CEK, PLAN-rmcp-policy-record.md Design 1)
export type {
  PolicyKey,
  PolicyKeyBinding,
  PolicyRecord,
  PolicyRecordBinding,
} from './policy-record.js';
export {
  decryptPolicyRecord,
  derivePolicyKey,
  encryptPolicyRecord,
  PolicyRecordIntegrityError,
  policyKeyInfo,
  policyRecordAad,
} from './policy-record.js';
// Recovery kit content and save check (D43)
export type { RecoveryKit, RecoveryKitInput } from './recovery-kit.js';
export { buildRecoveryKit, checkRecoveryKitSaved, KIT_CHECK_LENGTH } from './recovery-kit.js';
// The clear descriptor of a sealed console run
export type { DescribedCommand, DescribedRequest, RunDescriptor } from './run-descriptor.js';
export {
  decodeRunDescriptor,
  describeRun,
  encodeRunDescriptor,
  RUN_DESCRIPTOR_HEADER,
  targetsGrand,
  verifyRunDescriptor,
} from './run-descriptor.js';
// The slice of one run, sealed beside its command (Design E4)
// Sealed run-result object (PLAN-run-result-store RS1)
export type { RunResult, RunResultContext, RunResultInput } from './run-result.js';
export {
  openRunResult,
  openRunResultWithCek,
  RUN_RESULT_INFO,
  RUN_RESULT_KEY_PREFIX,
  RUN_RESULT_MAX_BYTES,
  RUN_RESULT_MAX_PLAINTEXT_BYTES,
  RUN_RESULT_MAX_SEALED_CHARS,
  RUN_RESULT_TAIL_MAX_BYTES,
  runResultObjectKey,
  sealRunResult,
  sealRunResultWithCek,
} from './run-result.js';
export type { RunSlice, RunSlicePolicyKey, RunSliceStepKey } from './run-slice.js';
export {
  assertRunSliceLive,
  importRunSlicePolicyKey,
  parseRunSlice,
  RUN_SLICE_TTL_MS,
  RunSliceError,
  runSlicePointers,
  runSlicePolicyKey,
  runSliceStepKey,
  splitAbsent,
  stepKeyOfSlice,
} from './run-slice.js';
// Scoped keys a hosted executor holds in place of the CEK (Design E4)
export type {
  AiConversationScope,
  ConversationKeyGrant,
  RequestKeys,
  RunResultKeyGrant,
  RunTailKeyGrant,
} from './scoped-keys.js';
export {
  AI_CONVERSATION_KEY_INFO,
  conversationKeyGrant,
  conversationTailScope,
  deriveAiConversationKey,
  deriveRunResultScopeKey,
  deriveRunTailScopeKey,
  deriveUnattendedCardKey,
  parseRequestKeys,
  RequestKeysError,
  RUN_RESULT_SCOPE_INFO,
  RUN_TAIL_SCOPE_INFO,
  runResultKeyGrant,
  runTailKeyGrant,
  runTailScopeOf,
  UNATTENDED_CARD_KEY_INFO,
} from './scoped-keys.js';
// SDK time-windowed derivation
export { generateSdkMaster, sdkDerive, sdkGetEpoch } from './sdk.js';
// Selective encryption
export type { LeafAadContext, PriorEnvelope, SelectiveEncryptOptions } from './selective.js';
export {
  leafAad,
  SliceMismatchError,
  selectiveDecrypt,
  selectiveDecryptSlice,
  selectiveDecryptWithConfigKey,
  selectiveEncrypt,
  UnsupportedEnvelopeVersionError,
  unwrapEnvelopeConfigKey,
} from './selective.js';
// CEK key slots (passkey / recovery-code) and machine secrets (D46)
export type {
  MachineSecretKdfParams,
  PasskeyTransport,
  SlotKdfParams,
  SlotMethod,
} from './slots.js';
export {
  deriveMachineSecretSlotSecret,
  deriveRecoverySlotSecret,
  generateMachineSecret,
  generateRecoveryCode,
  MachineSecretKdfParamsSchema,
  newMachineSecretParams,
  newPasskeySlotParams,
  newRecoverySlotParams,
  PASSKEY_TRANSPORTS,
  parseMachineSecret,
  parseRecoveryCode,
  parseSlotKdfParams,
  SLOT_METHODS,
  SlotKdfParamsSchema,
  unwrapCekForSlot,
  wrapCekForSlot,
} from './slots.js';
// Types
export type {
  AesEncryptResult,
  CekHandoffBlob,
  ConfigBinding,
  ConfigEnvelope,
  ConfigSensitiveData,
  EncryptedConfigPayload,
  EncryptedString,
  FullConfig,
} from './types.js';
// Unattended slices: user-approved leaf keys sealed to the executor or machine key that runs them (PLAN-config-unlock-security E6)
export type {
  ExpectedUnattendedSlice,
  UnattendedCardKeys,
  UnattendedConfigSlice,
  UnattendedScope,
  UnattendedSliceBinding,
  UnattendedSliceErrorCode,
  UnattendedSliceKind,
  UnattendedSlicePayload,
} from './unattended-slice.js';
export {
  assertUnattendedSliceLive,
  normalizeScope,
  openSliceDescriptor,
  openUnattendedSlice,
  parseUnattendedSlicePayload,
  recipientDigest,
  sealSliceDescriptor,
  sealUnattendedSlice,
  UNATTENDED_SLICE_KINDS,
  UNATTENDED_SLICE_MAX_MS,
  UnattendedSliceError,
  unattendedScopeDigest,
} from './unattended-slice.js';
export {
  isCurrentVaultClient,
  VAULT_CLIENT_HEADER,
  VAULT_CLIENT_OUTDATED,
  VAULT_CLIENT_VERSION,
} from './vault-client.js';
