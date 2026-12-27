/**
 * The executor of a delete that a person approved for a connected AI: the page told them that the machine keeps the disk,
 * so the one delete that reaches a machine is the function that keeps it. A renet without that function refuses it by name.
 * The plain `repository_delete` is never sent, whatever the command body or an older renet would make of it, and nor is a
 * keep that asks to end at once.
 */
import type { ExecuteOptions, ExecuteResult, Executor } from '../executor/types.js';

export const KEEP_FUNCTION = 'repository_delete_keep';
/** They only ask: what is kept, and whether a delete could keep it. */
const QUESTIONS: ReadonlySet<string> = new Set([
  'repository_deleted_list',
  'repository_delete_check',
]);

export const DELETE_NOT_KEPT = 'DELETE_NOT_KEPT';

/** Whether a machine call of such a run could end a disk. */
const endsDisk = ({ functionName, params }: ExecuteOptions): boolean =>
  functionName === KEEP_FUNCTION
    ? params?.now !== undefined
    : functionName.startsWith('repository_delete') && !QUESTIONS.has(functionName);

/** `inner`, for the machine calls of one approved delete. */
export function keepingDeletes(inner: Executor): Executor {
  return {
    execute(options: ExecuteOptions): Promise<ExecuteResult> {
      if (!endsDisk(options)) return inner.execute(options);
      return Promise.resolve({
        success: false,
        exitCode: 1,
        durationMs: 0,
        errorCode: DELETE_NOT_KEPT,
        error:
          'Nothing was deleted: this command service cannot yet delete an original so that its machine keeps the disk, and that is what the person approved.',
      });
    },
  };
}
