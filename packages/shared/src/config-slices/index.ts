/**
 * Per-command config slices (PLAN-config-unlock-security Design E4): the slice map keyed by
 * contract path key, its resolver over a document's wire sections, and the write intents a run on a
 * slice returns instead of writing the config. The keys that seal a slice live in
 * config-crypto/leaf-keys.ts.
 */

export {
  ARCHIVE_RETENTION_DAYS,
  ARCHIVED_FORKS_PER_NAME,
  type ArchiveReason,
  type AsideFields,
  archivedRecordOf,
  archiveKeyOf,
  asideFieldsOf,
  boundArchive,
  expiredRecords,
  type KeyHolder,
  liveKeyHolders,
  withAside,
} from './archive.js';
export { documentFromSections, wireSections } from './document.js';
export { entriesInWords, type MergedEntries, mergeEntries } from './entries.js';
export { LateResultRefusedError, type Versions } from './entry-view.js';
export {
  cuttableLeaves,
  leafPointersOf,
  missingSlicePointers,
  type RequestNames,
  type ResolvedSlice,
  requestNames,
  requestSeeds,
  requiredSectionsOf,
  resolveRule,
  resolveSlice,
  type SlicedCommand,
  type SliceRequest,
} from './resolve.js';
export {
  mergeScopeTrees,
  missingScopeNames,
  repoHomeOf,
  type ScopeNames,
  type ScopeTree,
  type ScopeTreeMachine,
  scopedPointers,
  scopeTreeOf,
} from './scoped.js';
export {
  BASE_ACCOUNT,
  BASE_MACHINE,
  KIND_SECTIONS,
  planeDefault,
  RESOURCE_SECTIONS,
  SLICE_OVERRIDES,
  type SliceRule,
  sliceRuleFor,
} from './slice-map.js';
export {
  beforeMachineCall,
  checkWriteIntents,
  diffSections,
  mergeWriteIntents,
  parseWriteIntents,
  type ReadSettings,
  type RunSettings,
  settingsAfterSave,
  settingsReadBy,
  type WriteIntent,
  WriteIntentRefusedError,
  type WriteIntents,
} from './write-intents.js';
