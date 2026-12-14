/**
 * /ai page row `watchOver`: the watch checks known exploited CVEs (KEV, OSV) across the repositories, opens a chat
 * per finding with a proposed fix, waits for a person's approval on the phone, and the repository is fixed. Source:
 * BRIEF facts sheet, AI shipped (agent/plans/PLAN-ai-security-fixes-mobile.md). Moved faithfully from
 * build-diagrams.mjs (operator: "All is wonderful"): the watched list, the red finding, the chat, the phone, the fixed
 * repository; colour-role fixes only (approval is pass, not a second amber key).
 * Level 2: the finding and the ask are `notifies`, the approval a plain link (green only on the check); check 24.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'watch-over',
  w: 400,
  h: 225,
  nodes: [
    // The watched repositories, one with a finding.
    {
      id: 'watched',
      kind: 'region',
      x: 16,
      y: 24,
      w: 104,
      h: 176,
      role: 'neutral',
      children: ['repo-1', 'finding', 'repo-3'],
    },
    { id: 'repo-1', kind: 'card', x: 28, y: 36, w: 80, h: 40, role: 'live' },
    { id: 'finding', kind: 'card', x: 28, y: 92, w: 80, h: 40, role: 'danger' },
    { id: 'repo-3', kind: 'card', x: 28, y: 148, w: 80, h: 40, role: 'live' },
    // The chat opened for the finding, with a proposed fix.
    { id: 'chat', kind: 'window', x: 152, y: 64, w: 88, h: 96, role: 'neutral', children: ['fix'] },
    { id: 'fix', kind: 'block', x: 164, y: 124, role: 'flow', strong: true },
    // A person approves on the phone; the repository is fixed.
    { id: 'phone', kind: 'phone', x: 264, y: 72, role: 'neutral' },
    { id: 'fixed', kind: 'card', x: 336, y: 92, w: 48, h: 40, role: 'live', children: ['healthy'] },
    { id: 'healthy', kind: 'check', x: 348, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'open-chat', from: 'finding', to: 'chat', means: 'notifies' },
    { id: 'ask', from: 'chat', to: 'phone', means: 'notifies' },
    { id: 'approved', from: 'phone', to: 'fixed', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'Finding from KEV and OSV' },
    { role: 'flow', text: 'Chat opened with a proposed fix' },
    { role: 'pass', mark: 'tick', text: 'Approved on phone, repo fixed' },
  ],
  timeline: [],
  description:
    'A watched list of repositories with one red finding opens a chat with a proposed fix; a person approves on a phone and the repository gets a check.',
};
