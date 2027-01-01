/**
 * The CLI nouns with no portal page, each with the reason it has none. Kept beside nouns.ts so the table stays
 * under the max-lines budget; VOCABULARY spreads these rows last, in this order.
 */
import type { VocabularyNoun } from './nouns.js';

export const CLI_ONLY_NOUNS: readonly VocabularyNoun[] = [
  {
    id: 'auth',
    cli: {
      kind: 'cli-only',
      path: 'auth',
      reason: 'Sign-in of this device; the portal signs in through its own login page.',
    },
  },
  {
    id: 'ops',
    cli: {
      kind: 'cli-only',
      path: 'ops',
      reason: 'The local KVM test fleet on the operator workstation.',
    },
  },
  {
    id: 'run',
    cli: {
      kind: 'cli-only',
      path: 'run',
      reason: 'Runs a renet function on a machine; the console calls it per command.',
    },
  },
  {
    id: 'executor-daemon',
    cli: {
      kind: 'cli-only',
      path: 'executor-daemon',
      reason: 'The hidden control surface of the local executor daemon.',
    },
  },
  {
    id: 'term',
    cli: {
      kind: 'cli-only',
      path: 'term',
      reason: 'An interactive SSH terminal from the local shell.',
    },
  },
  {
    id: 'advisory',
    cli: {
      kind: 'cli-only',
      path: 'advisory',
      reason:
        'Reads the signed advisory feed and runs its probe over a repository; the advisory board of the portal works on cases, a different surface.',
    },
  },
  {
    id: 'stack',
    cli: {
      kind: 'cli-only',
      path: 'stack',
      reason:
        'Proposes stack labels from the evidence of running containers; the portal sets the labels on the repository page.',
    },
  },
  {
    id: 'doctor',
    cli: {
      kind: 'cli-only',
      path: 'doctor',
      reason: 'Checks the local CLI install and its dependencies.',
    },
  },
  {
    id: 'tools',
    cli: { kind: 'cli-only', path: 'tools', reason: 'Local helper tools bundled with the CLI.' },
  },
  {
    id: 'update',
    cli: { kind: 'cli-only', path: 'update', reason: 'Updates the local CLI binary.' },
  },
  {
    id: 'preview',
    cli: {
      kind: 'cli-only',
      path: 'preview',
      reason: 'Preview environments of the local CLI build.',
    },
  },
  {
    id: 'telemetry',
    cli: {
      kind: 'cli-only',
      path: 'telemetry',
      reason: 'The switch for the usage data of this device; the portal has no device to switch.',
    },
  },
  {
    id: 'vscode',
    cli: {
      kind: 'cli-only',
      path: 'vscode',
      reason: 'Opens a local VS Code session on a repository.',
    },
  },
  {
    id: 'mcp',
    cli: { kind: 'cli-only', path: 'mcp', reason: 'The MCP server a local AI agent talks to.' },
  },
  {
    id: 'version',
    cli: { kind: 'cli-only', path: 'version', reason: 'Prints the local CLI version.' },
  },
  {
    id: 'completion',
    cli: {
      kind: 'cli-only',
      path: 'completion',
      reason: 'Shell completion scripts for the local shell.',
    },
  },
  {
    id: 'legal',
    cli: {
      kind: 'cli-only',
      path: 'legal',
      reason:
        'The bundled terms and third-party credits; the portal links the same documents in its footer.',
    },
  },
  {
    id: 'feedback',
    cli: {
      kind: 'cli-only',
      path: 'feedback',
      reason: 'Sends a report from the CLI with its local context.',
    },
  },
  {
    id: 'incident',
    cli: {
      kind: 'cli-only',
      path: 'incident',
      reason:
        'Declares and reads incidents; the portal Investigate page reads them as `forensics`.',
    },
  },
  {
    id: 'serve',
    cli: { kind: 'cli-only', path: 'serve', reason: 'The enterprise proxy executor daemon.' },
  },
  {
    id: 'server',
    cli: {
      kind: 'cli-only',
      path: 'server',
      reason: 'Installs and runs the self-hosted account server on a machine.',
    },
  },
  {
    id: 'backup',
    cli: {
      kind: 'cli-only',
      path: 'backup',
      reason: 'The backup verbs; the portal shows their storage and strategies.',
    },
  },
  {
    id: 'blueprint',
    cli: {
      kind: 'cli-only',
      path: 'blueprint',
      reason: 'Installs a ready-made app; in the portal the AI chat asks its questions on a form.',
    },
  },
];
