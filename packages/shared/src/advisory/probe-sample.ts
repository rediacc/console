/**
 * A draft advisory judged against a supplied probe sample, with no machine (PLAN-ai-security-fixes-mobile
 * Design E3, the root page's Preview): the sample stands in for a repository's containers, and the
 * shared probe engine (probe-engine.ts) runs the draft's probe spec over it exactly as `rdc advisory
 * check` runs it over a live Docker daemon, so the verdicts the preview shows are the ones a machine
 * with those containers would get.
 *
 * A sample names each container, optionally its image, environment, labels and published ports (the
 * kinds read from `docker inspect`), and the output each command probe printed, keyed by the probe's
 * id. A command probe with no output in the sample reads as a failed command, so its component is
 * `unknown`, never `unaffected`.
 */
import { z } from 'zod';
import {
  type ContainerDetails,
  type ContainerRuntime,
  type ContainerVerdict,
  checkRepository,
  type ExecOutcome,
  type JudgedAdvisory,
  probeCommand,
} from './probe-engine.js';

/** The text shown when a schema issue carries no message. */
const NO_ISSUE_MESSAGE = 'invalid';

/** The most containers one sample may name. */
export const PROBE_SAMPLE_MAX_CONTAINERS = 32;

const sampleOutputSchema = z.union([
  z.string().max(262_144),
  z.strictObject({ exitCode: z.number().int().min(0).max(255), output: z.string().max(262_144) }),
]);

const sampleContainerSchema = z.strictObject({
  name: z.string().min(1).max(128),
  image: z.string().max(256).default(''),
  env: z.array(z.string().max(4096)).max(256).default([]),
  labels: z.record(z.string().max(256), z.string().max(4096)).default({}),
  ports: z
    .array(
      z.strictObject({
        containerPort: z.number().int().min(1).max(65_535),
        hostIp: z.string().max(64).default(''),
        hostPort: z.string().max(16).default(''),
      })
    )
    .max(64)
    .default([]),
  /** Each command probe's output by probe id: the text it printed (exit 0), or `{ exitCode, output }`. */
  outputs: z.record(z.string().max(64), sampleOutputSchema).default({}),
});

export const probeSampleSchema = z.strictObject({
  containers: z.array(sampleContainerSchema).min(1).max(PROBE_SAMPLE_MAX_CONTAINERS),
});
export interface ProbeSample extends z.infer<typeof probeSampleSchema> {}

/** Why a sample was refused: not JSON, or not the sample shape (with the first issue). */
export class ProbeSampleError extends Error {}

/** Parse a sample from the text the preview dialog sends; throws ProbeSampleError. */
export function parseProbeSample(text: string): ProbeSample {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProbeSampleError('The sample is not JSON.');
  }
  const parsed = probeSampleSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` at ${issue.path.join('.')}` : '';
    throw new ProbeSampleError(
      `The sample is malformed${where}: ${issue?.message ?? NO_ISSUE_MESSAGE}`
    );
  }
  return parsed.data;
}

/** A runtime that answers the engine from the sample: each built command maps back to its probe id. */
export function sampleRuntime(advisory: JudgedAdvisory, sample: ProbeSample): ContainerRuntime {
  // Two probes can build the identical command (config-match probes on one path with different
  // patterns): a command maps to every probe id that builds it, and the real run would answer both alike.
  const byCommand = new Map<string, string[]>();
  for (const probe of advisory.probe.probes) {
    const command = probeCommand(probe);
    if (command !== null) byCommand.set(command, [...(byCommand.get(command) ?? []), probe.id]);
  }
  const containers = new Map(sample.containers.map((c) => [c.name, c]));
  return {
    listContainers: () =>
      Promise.resolve(sample.containers.map((c) => ({ name: c.name, image: c.image }))),
    inspect: (name) => {
      const c = containers.get(name);
      if (!c) return Promise.resolve(null);
      const details: ContainerDetails = {
        image: c.image,
        env: c.env,
        labels: c.labels,
        ports: c.ports,
      };
      return Promise.resolve(details);
    },
    exec: (name, command): Promise<ExecOutcome> => {
      const outputs = containers.get(name)?.outputs ?? {};
      const probeId = byCommand.get(command)?.find((id) => outputs[id] !== undefined);
      const answer = probeId === undefined ? undefined : outputs[probeId];
      if (answer === undefined) return Promise.resolve({ ok: false, exitCode: 127, output: '' });
      const { exitCode, output } =
        typeof answer === 'string' ? { exitCode: 0, output: answer } : answer;
      return Promise.resolve({ ok: exitCode === 0, exitCode, output });
    },
  };
}

/** Every container of the sample against the advisory, one verdict row each. */
export function judgeSample(
  advisory: JudgedAdvisory,
  sample: ProbeSample
): Promise<ContainerVerdict[]> {
  return checkRepository(advisory, 'sample', sampleRuntime(advisory, sample));
}
