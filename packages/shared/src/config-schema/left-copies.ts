import { z } from 'zod';
import { absolutePath, resourceName } from './primitives.js';

/**
 * Copies of apps that rdc has left on a machine while no entry of the config names them (packages/cli/src/services/config/left-copies.ts).
 * A list that this version does not know is kept.
 */
export const LeftCopiesSchema = z
  .object({
    /**
     * Base copies of pushes that are still on these machines while no push record names them any more, by the GUID of the copy: a
     * delete has not removed them there (packages/cli/src/services/config/left-push-bases.ts). `guid` is that of the app.
     */
    pushBases: z
      .record(
        z.string(),
        z.object({
          repository: z.string(),
          guid: z.string(),
          machines: z.array(resourceName),
          since: z.string(),
        })
      )
      .optional(),
    /**
     * Where the temporary copy of `repo fork --to <machine>` lies, by the GUID of the fork: the entry names the machine it goes to
     * (packages/cli/src/services/repo/temporary-forks.ts). The note goes with the copy.
     */
    temporaryForks: z
      .record(
        z.string(),
        z.object({ machine: resourceName, datastore: absolutePath.optional(), since: z.string() })
      )
      .optional(),
  })
  .loose();
