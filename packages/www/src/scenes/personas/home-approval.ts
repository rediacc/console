/**
 * Home page, third difference ("Anything risky waits for the user's passkey: one command, approved once"): a risky command
 * from a script or an AI does not go straight to production; it detours through a person's phone, waits there, and
 * runs once the passkey approves it. Source: agent/plans/PLAN-console-ai-*.md, PLAN-sma-security-first.md (passkey
 * approvals, one command, once).
 * Rows review r4: home r3 and /ai r3 showed the identical approvals picture. /ai keeps its two lanes (approved, and
 * void when the target changed); home gets its own composition, the detour: the command dips down to the phone,
 * waits (warn clock), is approved with a filled secret key, and only then reaches production.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'home-approval',
  w: 400,
  h: 225,
  nodes: [
    // The script or the AI with a risky command.
    { id: 'command', kind: 'window', x: 16, y: 24, w: 112, h: 72, role: 'neutral' },
    // Production, where it runs once approved.
    {
      id: 'production',
      kind: 'card',
      x: 272,
      y: 24,
      w: 112,
      h: 72,
      role: 'live',
      children: ['ran'],
    },
    { id: 'ran', kind: 'check', x: 316, y: 48, size: 24, role: 'pass' },
    // The detour: the person's phone, where the command waits for the passkey.
    {
      id: 'phone',
      kind: 'phone',
      x: 168,
      y: 96,
      w: 64,
      h: 112,
      role: 'neutral',
      children: ['waits', 'passkey'],
    },
    { id: 'waits', kind: 'clock', x: 188, y: 116, size: 24, role: 'warn' },
    { id: 'passkey', kind: 'key', x: 184, y: 156, size: 32, role: 'secret' },
  ],
  edges: [
    {
      id: 'to-phone',
      from: 'command',
      to: 'phone',
      means: 'links',
      points: [
        { x: 72, y: 96 },
        { x: 72, y: 152 },
        { x: 164, y: 152 },
      ],
    },
    {
      id: 'to-production',
      from: 'phone',
      to: 'production',
      means: 'links',
      points: [
        { x: 232, y: 152 },
        { x: 328, y: 152 },
        { x: 328, y: 100 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'warn', text: 'Anything risky waits for you' },
    { role: 'secret', mark: 'key', text: 'Your passkey approves one command, once' },
    { role: 'pass', mark: 'tick', text: 'Then it runs on production' },
  ],
  timeline: [],
  description:
    "A risky command from a script or an AI does not go straight to production: it dips down to a person's phone, waits there for the passkey, and only then runs on production.",
};
