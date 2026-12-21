// Entry point: the catalog is split by responsibility under ./cli-reference-catalog/.
export { LOCAL_GROUPS, rerootCommands, tk } from './cli-reference-catalog/aliases.js';
export {
  brokenRule,
  SHELL_FENCE_LANGS,
  TARGET_DOC_CATEGORIES,
  toAnchorId,
  toGroupAnchorId,
} from './cli-reference-catalog/catalog.js';
export {
  mergeContinuationLines,
  parseRdcCommand,
  rdcCommandPath,
} from './cli-reference-catalog/parse.js';
