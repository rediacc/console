/**
 * Stack label proposal (PLAN-ai-security-fixes-mobile Design D2-D3, box SL2).
 *
 * `rdc stack propose <repo>` collects evidence from the repository's running containers through the read-only
 * container calls the advisory check uses (`container_list`, and a fixed process and package listing through
 * `container_exec`), and proposes the stack labels the evidence supports, one evidence line each. A label needs a
 * running process, an image or an installed package. A document or a plan that only mentions a technology is not
 * evidence: README text and compose comments are kept as `mentions` so the proposal can say what it ignored, and they
 * never produce a label.
 *
 * The same rule binds a model. {@link STACK_PROPOSE_PROMPT} is the instruction an agent conversation runs under when
 * the user clicks "Propose labels", and {@link acceptModelProposals} drops every label a model returns whose evidence
 * line is not one the collector actually saw, so a model that reads a README cannot add a label either. The user then
 * approves, edits or rejects each label in the web panel; nothing here stores a label.
 */
import {
  isStackComponent,
  STACK_LABEL_EXPLANATION,
  type StackEvidenceKind,
  type StackProposal,
  stackProposalSchema,
} from '@rediacc/shared/stack-labels';
import type { ContainerRuntime } from '../advisory/probe-engine.js';

/** One observed fact about a running container. */
export interface StackEvidence {
  kind: StackEvidenceKind;
  container: string;
  /** The observed value: a process name, an image reference or a package name. */
  value: string;
}

/** What the collector read: the facts, the documents it ignored, and the containers it could not read. */
export interface CollectedEvidence {
  evidence: StackEvidence[];
  /** Text that names a technology without proving it runs (README, plans, compose comments). Never a label. */
  mentions: string[];
  /** Containers whose process or package listing failed; the proposal is partial for them. */
  unreadable: string[];
}

export interface StackProposalResult {
  repo: string;
  proposals: StackProposal[];
  /** Components a mention named that no evidence supports: shown so the user sees why they were not proposed. */
  ignoredMentions: string[];
  unreadable: string[];
  explanation: string;
}

/** The fixed listing commands; nothing from the repository reaches them. */
export const PROCESS_LIST_COMMAND =
  'for f in /proc/[0-9]*/comm; do cat "$f" 2>/dev/null; done | sort -u';
export const PACKAGE_LIST_COMMAND =
  "dpkg-query -W -f='${Package}\\n' 2>/dev/null || apk info 2>/dev/null || rpm -qa --qf '%{NAME}\\n' 2>/dev/null || true";

/** At most this many lines of a listing are kept per container. */
const LISTING_LINE_CAP = 2000;

interface Matcher {
  /** Process names (`/proc/<pid>/comm`, at most 15 characters). */
  processes: RegExp;
  /** The image repository's last path segment. */
  images: RegExp;
  /** Installed package names. */
  packages: RegExp;
  /** Words that name the component in prose (for the ignored-mentions line). */
  words: RegExp;
}

/** How each label of the predefined list is recognised in evidence. Every label of the list has a row. */
export const STACK_MATCHERS: Readonly<Record<string, Matcher>> = {
  nginx: {
    processes: /^nginx$/,
    images: /^(nginx|openresty)$/,
    packages: /^nginx(-\w+)?$/,
    words: /\bnginx\b/i,
  },
  openssl: {
    processes: /^openssl$/,
    images: /^openssl$/,
    packages: /^(openssl|libssl\d[\w.]*)$/,
    words: /\bopenssl\b/i,
  },
  openssh: {
    processes: /^sshd$/,
    images: /^openssh(-server)?$/,
    packages: /^(openssh|openssh-server|openssh-client)$/,
    words: /\bopenssh\b|\bsshd\b/i,
  },
  php: {
    processes: /^php(-fpm)?[\d.]*$/,
    images: /^php$/,
    packages: /^php[\d.]*(-fpm|-cli)?$/,
    words: /\bphp\b/i,
  },
  postgres: {
    processes: /^postgres$/,
    images: /^(postgres|postgis)$/,
    packages: /^postgresql-?\d+$/,
    words: /\bpostgres(ql)?\b/i,
  },
  mariadb: {
    processes: /^(mariadbd|mysqld)$/,
    images: /^(mariadb|mysql)$/,
    packages: /^(mariadb(-server)?|mysql-server)$/,
    words: /\bmariadb\b|\bmysql\b/i,
  },
  redis: {
    processes: /^redis-server$/,
    images: /^(redis|valkey)$/,
    packages: /^redis(-server)?$/,
    words: /\bredis\b/i,
  },
  node: {
    processes: /^node$/,
    images: /^node$/,
    packages: /^nodejs$/,
    words: /\bnode(\.js|js)?\b/i,
  },
  python: {
    processes: /^python[\d.]*$/,
    images: /^python$/,
    packages: /^python3(\.\d+)?$/,
    words: /\bpython\b/i,
  },
  glibc: {
    processes: /^$/,
    images: /^$/,
    packages: /^(libc6|glibc)$/,
    words: /\bglibc\b/i,
  },
  musl: {
    processes: /^$/,
    images: /^alpine$/,
    packages: /^musl$/,
    words: /\bmusl\b/i,
  },
  curl: {
    processes: /^curl$/,
    images: /^curl$/,
    packages: /^(curl|libcurl\d*[\w-]*)$/,
    words: /\bcurl\b/i,
  },
  traefik: {
    processes: /^traefik$/,
    images: /^traefik$/,
    packages: /^traefik$/,
    words: /\btraefik\b/i,
  },
  'docker-engine': {
    processes: /^dockerd$/,
    images: /^(docker|dind)$/,
    packages: /^(docker-ce|docker\.io|docker-engine)$/,
    words: /\bdocker engine\b|\bdockerd\b/i,
  },
  runc: {
    processes: /^runc$/,
    images: /^runc$/,
    packages: /^runc$/,
    words: /\brunc\b/i,
  },
  containerd: {
    processes: /^containerd$/,
    images: /^containerd$/,
    packages: /^containerd(\.io)?$/,
    words: /\bcontainerd\b/i,
  },
};

/** The image repository's last path segment, without registry, tag or digest: `docker.io/library/nginx:1.27` -> `nginx`. */
export function imageName(ref: string): string {
  const noDigest = ref.split('@')[0] ?? '';
  const last = noDigest.split('/').pop() ?? '';
  return (last.split(':')[0] ?? '').toLowerCase();
}

function lines(output: string): string[] {
  return output
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.length <= 200)
    .slice(0, LISTING_LINE_CAP);
}

/**
 * Read the running containers of one repository: each image, its process names and its installed packages. `mentions`
 * are passed through untouched (the caller may hand the repo's README or plan text); they are never matched.
 */
export async function collectStackEvidence(
  runtime: ContainerRuntime,
  mentions: readonly string[] = []
): Promise<CollectedEvidence> {
  const evidence: StackEvidence[] = [];
  const unreadable: string[] = [];
  const listed = (
    container: string,
    kind: 'process' | 'package',
    outcome: { ok: boolean; output: string }
  ): StackEvidence[] =>
    outcome.ok ? lines(outcome.output).map((value) => ({ kind, container, value })) : [];
  for (const c of await runtime.listContainers()) {
    if (c.image) evidence.push({ kind: 'image', container: c.name, value: c.image });
    const procs = await runtime.exec(c.name, PROCESS_LIST_COMMAND);
    const pkgs = await runtime.exec(c.name, PACKAGE_LIST_COMMAND);
    if (!procs.ok && !pkgs.ok) unreadable.push(c.name);
    evidence.push(...listed(c.name, 'process', procs), ...listed(c.name, 'package', pkgs));
  }
  return { evidence, mentions: [...mentions], unreadable };
}

function matches(component: string, e: StackEvidence): boolean {
  const m = STACK_MATCHERS[component];
  if (!m) return false;
  if (e.kind === 'process') return m.processes.test(e.value);
  if (e.kind === 'image') return m.images.test(imageName(e.value));
  return m.packages.test(e.value);
}

/** Evidence order: a running process is the strongest line, then the image, then an installed package. */
const KIND_RANK: Record<StackEvidenceKind, number> = { process: 0, image: 1, package: 2 };

function evidenceLine(e: StackEvidence): string {
  if (e.kind === 'process') return `process ${e.value} runs in ${e.container}`;
  if (e.kind === 'image') return `container ${e.container} runs image ${e.value}`;
  return `package ${e.value} is installed in ${e.container}`;
}

/** The deterministic proposal: every label with at least one evidence line, the strongest line kept. */
export function proposeFromEvidence(
  repo: string,
  collected: CollectedEvidence
): StackProposalResult {
  const proposals: StackProposal[] = [];
  for (const component of Object.keys(STACK_MATCHERS)) {
    const best = collected.evidence
      .filter((e) => matches(component, e))
      .sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind])[0];
    if (!best) continue;
    proposals.push({
      component,
      evidence: { kind: best.kind, container: best.container, line: evidenceLine(best) },
    });
  }
  const proposed = new Set(proposals.map((p) => p.component));
  const ignoredMentions = Object.entries(STACK_MATCHERS)
    .filter(([id, m]) => !proposed.has(id) && collected.mentions.some((text) => m.words.test(text)))
    .map(([id]) => id);
  return {
    repo,
    proposals,
    ignoredMentions,
    unreadable: collected.unreadable,
    explanation: STACK_LABEL_EXPLANATION,
  };
}

/**
 * The instruction a "Propose labels" agent conversation runs under. It carries the predefined list and the rule that
 * a mention is not evidence; the reply is parsed by {@link acceptModelProposals}.
 */
export const STACK_PROPOSE_PROMPT = [
  'Propose stack labels for one repository from its running containers.',
  `Labels come only from this list: ${Object.keys(STACK_MATCHERS).join(', ')}.`,
  'Read the containers with read-only calls only: the container list, the image of each container, its running processes and its installed packages.',
  'A label needs evidence: a running process, an image or an installed package. A README, a plan, a comment or any document that only mentions a technology is not evidence, even when it says the technology is used.',
  'Give each label exactly one evidence line naming the container and what was observed. Propose nothing you cannot back with such a line.',
  'Answer with JSON only: {"proposals":[{"component":"<label>","evidence":{"kind":"process|image|package","container":"<name>","line":"<what was observed>"}}]}.',
].join('\n');

/**
 * Keep only the model's proposals that are labels of the list and whose evidence matches a fact the collector saw in
 * the named container. A proposal backed by a mention alone, or naming a container or value never observed, is
 * dropped.
 */
export function acceptModelProposals(raw: unknown, collected: CollectedEvidence): StackProposal[] {
  const list = (raw as { proposals?: unknown } | null)?.proposals;
  if (!Array.isArray(list)) return [];
  const out: StackProposal[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const parsed = stackProposalSchema.safeParse(item);
    if (!parsed.success || !isStackComponent(parsed.data.component)) continue;
    const p = parsed.data;
    if (seen.has(p.component)) continue;
    const backed = collected.evidence.some(
      (e) =>
        e.kind === p.evidence.kind &&
        e.container === p.evidence.container &&
        matches(p.component, e) &&
        p.evidence.line.includes(e.kind === 'image' ? imageName(e.value) : e.value)
    );
    if (!backed) continue;
    seen.add(p.component);
    out.push(p);
  }
  return out;
}
