// REFERENCE ONLY. A pure, idempotent reducer: same events in, same frame out.
// Families render a RunFrame; they never keep their own timers for the truth.
// Replay ("Show animation") = feed the stored events again.

import type { RunEvent, RunFrame, StepFrame } from './types.ts';

export function initialFrame(runId: string): RunFrame {
  return { runId, status: 'planned', lastSeq: -1, steps: [], activeIndex: -1, data: {}, cancellable: false };
}

export function reduce(frame: RunFrame, e: RunEvent): RunFrame {
  if (e.runId !== frame.runId || e.seq <= frame.lastSeq) return frame; // ignore duplicates and replays
  const f: RunFrame = structuredClone(frame);
  f.lastSeq = e.seq;
  f.announce = undefined;
  const t = Date.parse(e.ts);
  const idx = (id: unknown) => f.steps.findIndex((s) => s.id === id);

  switch (e.type) {
    case 'run.planned': {
      f.command = e.command as string;
      f.steps = (e.steps as { id: string; internal?: string[] }[]).map<StepFrame>((s) => ({
        id: s.id, state: 'pending', internal: (s.internal ?? []).map((name) => ({ name, state: 'pending' })),
      }));
      break;
    }
    case 'step.started': {
      const i = idx(e.stepId);
      if (i < 0) break;
      f.status = 'running';
      f.activeIndex = i;
      f.steps[i].state = 'active';
      f.steps[i].startedAt = t;
      f.announce = `Step ${i + 1} of ${f.steps.length}`;
      break;
    }
    case 'step.internal': {
      const s = f.steps[idx(e.stepId)];
      const it = s?.internal.find((x) => x.name === e.internal);
      if (it) { it.state = e.status === 'ended' ? 'done' : 'active'; if (typeof e.ms === 'number') it.ms = e.ms; }
      break;
    }
    case 'step.progress': {
      const s = f.steps[idx(e.stepId)];
      if (s) s.progress = { ...s.progress, ...pick(e, ['bytesDone', 'bytesTotal', 'rateBps', 'itemsDone', 'itemsTotal']) };
      break;
    }
    case 'step.retry': {
      const i = idx(e.stepId);
      if (i < 0) break;
      f.steps[i].state = 'retrying';
      f.steps[i].attempt = { n: e.attempt as number, of: e.maxAttempts as number, reason: e.reason as string | undefined };
      f.announce = `Step ${i + 1}, attempt ${e.attempt} of ${e.maxAttempts}`;
      break;
    }
    case 'step.ended': {
      const i = idx(e.stepId);
      if (i < 0) break;
      const s = f.steps[i];
      s.state = 'done';
      s.ms = typeof e.ms === 'number' ? e.ms : s.startedAt ? t - s.startedAt : undefined;
      s.internal.forEach((x) => { if (x.state !== 'done') x.state = 'done'; });
      break;
    }
    case 'step.failed': {
      const i = idx(e.stepId);
      if (i < 0) break;
      const err = e.error as { code?: string; message: string };
      f.steps[i].state = 'failed';
      f.steps[i].error = { internal: e.internal as string | undefined, code: err?.code, message: err?.message ?? 'Failed', resumable: !!e.resumable };
      f.steps.slice(i + 1).forEach((s) => { s.state = 'not-run'; });
      f.status = 'failed';
      f.cancellable = false;
      f.announce = `Step ${i + 1} failed`;
      break;
    }
    case 'run.cancellable': f.cancellable = !!e.cancellable; break;
    case 'run.cancelled': {
      const i = idx(e.atStepId);
      if (i >= 0) { f.steps[i].state = 'cancelled'; f.steps.slice(i + 1).forEach((s) => { s.state = 'not-run'; }); }
      f.status = 'cancelled';
      f.cancellable = false;
      f.announce = 'Cancelled';
      break;
    }
    case 'run.data': f.data[e.key as string] = e.value; break;
    case 'run.leftBehind': f.leftBehind = { checked: !!e.checked, items: (e.items as unknown[]) ?? [], cleanup: e.cleanup as string | undefined }; break;
    case 'run.finished': {
      if (f.status !== 'failed' && f.status !== 'cancelled') f.status = e.status as RunFrame['status'];
      f.endState = e.endState as string | undefined;
      f.result = e.result;
      f.activeIndex = -1;
      f.cancellable = false;
      if (f.status === 'succeeded') f.announce = 'Done';
      break;
    }
  }
  return f;
}

export const replay = (runId: string, events: RunEvent[]) =>
  [...events].sort((a, b) => a.seq - b.seq).reduce(reduce, initialFrame(runId));

function pick(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => typeof o[k] === 'number').map((k) => [k, o[k]]));
}
