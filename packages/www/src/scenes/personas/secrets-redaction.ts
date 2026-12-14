/**
 * /ai page row `secrets`: the AI never sees a secret. One redactor sits between tool output and the model (and scans
 * the outgoing prompt again); the person keeps the values behind a hidden-from-AI lock. Source: BRIEF facts sheet, AI
 * shipped (agent/plans/PLAN-sma-secrets.md). Moved faithfully from build-diagrams.mjs (operator: "All is wonderful"):
 * the same terminal, redactor and two windows; colour-role fixes only (the masked value is the kit's null outcome).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'secrets-redaction',
  w: 400,
  h: 225,
  nodes: [
    // Tool output with two secret values.
    {
      id: 'output',
      kind: 'window',
      x: 16,
      y: 48,
      w: 112,
      h: 128,
      role: 'neutral',
      children: ['secret-1', 'text-1', 'secret-2', 'text-2'],
    },
    { id: 'secret-1', kind: 'block', x: 28, y: 100, role: 'secret' },
    { id: 'text-1', kind: 'line', x: 56, y: 112, to: [{ x: 108, y: 112 }], role: 'neutral' },
    { id: 'secret-2', kind: 'block', x: 28, y: 136, role: 'secret' },
    { id: 'text-2', kind: 'line', x: 56, y: 148, to: [{ x: 96, y: 148 }], role: 'neutral' },
    // The redactor, and its second scan of the prompt.
    {
      id: 'redactor',
      kind: 'card',
      x: 160,
      y: 80,
      w: 64,
      h: 64,
      role: 'flow',
      children: ['scan-1', 'scan-2', 'scan-3'],
    },
    { id: 'scan-1', kind: 'line', x: 172, y: 96, to: [{ x: 212, y: 96 }], role: 'flow' },
    { id: 'scan-2', kind: 'line', x: 172, y: 112, to: [{ x: 200, y: 112 }], role: 'flow' },
    { id: 'scan-3', kind: 'line', x: 172, y: 128, to: [{ x: 208, y: 128 }], role: 'flow' },
    // The model: the values are not there.
    {
      id: 'model',
      kind: 'window',
      x: 264,
      y: 16,
      w: 120,
      h: 88,
      role: 'neutral',
      children: ['masked'],
    },
    { id: 'masked', kind: 'empty', x: 276, y: 72, w: 40, h: 24, role: 'neutral', outcome: 'none' },
    // The person: the value, behind a hidden-from-AI lock.
    {
      id: 'person',
      kind: 'window',
      x: 264,
      y: 120,
      w: 120,
      h: 88,
      role: 'neutral',
      children: ['value', 'hidden'],
    },
    { id: 'value', kind: 'block', x: 276, y: 176, role: 'secret' },
    { id: 'hidden', kind: 'lock', x: 352, y: 176, size: 20, role: 'neutral' },
  ],
  edges: [
    { id: 'into-redactor', from: 'output', to: 'redactor', role: 'flow' },
    { id: 'to-model', from: 'redactor', to: 'model', role: 'flow', side: 'right' },
    { id: 'to-person', from: 'redactor', to: 'person', role: 'flow', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: 'Secret values in tool output' },
    { role: 'flow', text: 'Redactor, plus a second scan of the prompt' },
    { role: 'neutral', text: 'Hidden from the AI, locked for you' },
  ],
  timeline: [],
  description:
    'A terminal with two secret values passes through a redactor; the model window gets an empty slot where the values were, and the person window keeps a value behind a lock.',
};
