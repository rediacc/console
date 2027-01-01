/**
 * Stack labels (PLAN-ai-security-fixes-mobile Design D1, D4): the predefined list a repo's labels come from.
 *
 * `STACK_COMPONENTS` is the advisory component taxonomy (Design F2, `advisory_components`): each label is a watched
 * component slug with its display name and the OSV ecosystems it ships through. A label outside the list is refused
 * by the account server, and the account test holds the list equal to the taxonomy seed, so a label always names a
 * component an advisory can target.
 *
 * Labels are stored unencrypted by ruling (ASKED:2026-12-01T13:24Z): they target emergency advisory cases and seed
 * the fix prompt's first step. `STACK_LABEL_EXPLANATION` is the short reason the approval panel shows.
 */
import { z } from 'zod';

export interface StackComponent {
  /** The advisory component slug, also the label's stored value. */
  id: string;
  /** The display name. */
  name: string;
  /** The OSV ecosystems the component's packages ship through. */
  ecosystems: readonly string[];
}

export const STACK_COMPONENTS: readonly StackComponent[] = [
  { id: 'nginx', name: 'nginx', ecosystems: ['Debian', 'Alpine'] },
  { id: 'openssl', name: 'OpenSSL', ecosystems: ['Debian', 'Alpine'] },
  { id: 'openssh', name: 'OpenSSH', ecosystems: ['Debian', 'Alpine'] },
  { id: 'php', name: 'PHP', ecosystems: ['Debian', 'Alpine'] },
  { id: 'postgres', name: 'PostgreSQL', ecosystems: ['Debian', 'Alpine'] },
  { id: 'mariadb', name: 'MariaDB', ecosystems: ['Debian', 'Alpine'] },
  { id: 'redis', name: 'Redis', ecosystems: ['Debian', 'Alpine'] },
  { id: 'node', name: 'Node.js', ecosystems: ['Debian', 'Alpine'] },
  { id: 'python', name: 'Python', ecosystems: ['Debian', 'Alpine'] },
  { id: 'glibc', name: 'GNU C Library', ecosystems: ['Debian'] },
  { id: 'musl', name: 'musl libc', ecosystems: ['Alpine'] },
  { id: 'curl', name: 'curl', ecosystems: ['Debian', 'Alpine'] },
  { id: 'traefik', name: 'Traefik', ecosystems: ['Go'] },
  { id: 'docker-engine', name: 'Docker Engine', ecosystems: ['Go'] },
  { id: 'runc', name: 'runc', ecosystems: ['Go'] },
  { id: 'containerd', name: 'containerd', ecosystems: ['Go'] },
];

export const STACK_COMPONENT_IDS: readonly string[] = STACK_COMPONENTS.map((c) => c.id);

/** Whether `id` is a label of the predefined list. */
export function isStackComponent(id: string): boolean {
  return STACK_COMPONENT_IDS.includes(id);
}

/** The display name of a label, or the slug itself for one outside the list. */
export function stackComponentName(id: string): string {
  return STACK_COMPONENTS.find((c) => c.id === id)?.name ?? id;
}

/** Who chose a label: the AI proposal the user approved, or the user's own pick. */
export const STACK_LABEL_SOURCES = ['ai', 'manual'] as const;
export type StackLabelSource = (typeof STACK_LABEL_SOURCES)[number];

export const stackLabelInputSchema = z.strictObject({
  component: z.string().refine(isStackComponent, 'not a label of the predefined list'),
  source: z.enum(STACK_LABEL_SOURCES),
});

/** `PUT /repos/:ref/stack-labels`: the repo's whole approved set, replacing the stored one. */
export const stackLabelsPutSchema = z
  .strictObject({
    teamId: z.string().min(1).max(64),
    labels: z.array(stackLabelInputSchema).max(STACK_COMPONENTS.length),
  })
  .refine(
    (v) => new Set(v.labels.map((l) => l.component)).size === v.labels.length,
    'a label appears once'
  );
export interface StackLabelsPut {
  teamId: string;
  labels: Array<{ component: string; source: StackLabelSource }>;
}

/** A stored, approved label as the server returns it. */
export interface StackLabel {
  component: string;
  source: StackLabelSource;
  approvedBy: string;
  approvedAt: string;
}

/**
 * One proposed label with the line of evidence that supports it (Design D2). Evidence is a running process, an image
 * layer or an installed package, never a document that only mentions the technology.
 */
export const STACK_EVIDENCE_KINDS = ['process', 'image', 'package'] as const;
export type StackEvidenceKind = (typeof STACK_EVIDENCE_KINDS)[number];

export const stackProposalSchema = z.strictObject({
  component: z.string().refine(isStackComponent, 'not a label of the predefined list'),
  evidence: z.strictObject({
    kind: z.enum(STACK_EVIDENCE_KINDS),
    container: z.string().max(256).optional(),
    line: z.string().min(1).max(500),
  }),
});
export interface StackProposal {
  component: string;
  evidence: { kind: StackEvidenceKind; container?: string; line: string };
}

/** The approval panel's explanation (Design D3). */
export const STACK_LABEL_EXPLANATION =
  'Labels tell Rediacc which security alerts concern this repo, so an urgent fix reaches the right team first and the agent starts from the right component. They are stored unencrypted.';
