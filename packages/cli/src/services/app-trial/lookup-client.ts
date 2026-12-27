/** Asks the account server for an app by its name (`POST app-lookup`), for the person of a chat. It asks no other site itself. */
import type { ImageOrigin } from '@rediacc/shared/app-lookup';
import { z } from 'zod';
import { accountServerFetch } from '../account/account-client.js';
import { type ExecutorPrincipal, withExecutorPrincipal } from '../account/executor-principal.js';

const ROUTE = '/account/api/v1/app-lookup';
const TOO_MANY = 429;

const candidateSchema = z.object({
  image: z.string().regex(/^[a-z0-9][a-z0-9._/-]{0,199}$/),
  version: z
    .string()
    .regex(/^\w[\w.-]{0,127}$/)
    .optional(),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  architectures: z.array(z.string().max(20)).max(30),
  origin: z.object({
    mark: z.enum(['docker_official', 'docker_verified']).optional(),
    link: z.enum(['same_owner', 'both_directions']).optional(),
    why: z.enum(['no_source', 'other_source', 'not_named', 'only_named', 'fork']).optional(),
    needsOwnYes: z.boolean(),
  }),
  project: z
    .object({
      repository: z.string().regex(/^[\w.-]{1,100}\/[\w.-]{1,100}$/),
      stars: z.number().int().nonnegative(),
      createdAt: z.iso.date(),
      website: z.string().max(200).optional(),
    })
    .optional(),
  otherPlace: z
    .string()
    .regex(/^[a-z0-9][a-z0-9._/-]{0,199}$/)
    .optional(),
  release: z
    .string()
    .regex(/^v?[\d.]{1,30}$/)
    .optional(),
});

export interface FoundApp {
  /** The name of the image without version and digest. */
  image: string;
  /** Absent for a digest that the person named without a tag. */
  version?: string;
  digest: string;
  architectures: string[];
  origin: ImageOrigin;
  project?: { repository: string; stars: number; createdAt: string; website?: string };
  /** The newest release of the project, when the image is another version. */
  release?: string;
  /** The name of the same app at Docker Hub, which was not looked at. */
  otherPlace?: string;
}

const answerSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('searched'),
    isComplete: z.boolean(),
    hasMoreProjects: z.boolean(),
    candidates: z.array(candidateSchema).max(3),
  }),
  z.object({
    status: z.literal('unavailable'),
    why: z.enum(['limited', 'unreachable', 'other_registry']),
  }),
]);
export type LookupAnswer =
  /** `isComplete` is false when a source or a limit cut the search, so there can be others. */
  | {
      status: 'searched';
      isComplete: boolean;
      /** More projects of a similar name were found than were read. */
      hasMoreProjects: boolean;
      candidates: FoundApp[];
    }
  | { status: 'unavailable'; why: 'limited' | 'unreachable' | 'other_registry' };

/** The answer for `name`. Every failure is "not now", so that nobody hears that an app does not exist because a server was away. */
export async function lookUpApp(name: string, principal: ExecutorPrincipal): Promise<LookupAnswer> {
  try {
    const answer = await withExecutorPrincipal(principal, () =>
      accountServerFetch(ROUTE, { method: 'POST', body: { name }, ipRebind: false })
    );
    return answerSchema.parse(answer);
  } catch (error) {
    const isLimit = (error as { status?: unknown } | null)?.status === TOO_MANY;
    return { status: 'unavailable', why: isLimit ? 'limited' : 'unreachable' };
  }
}
