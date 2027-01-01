// REFERENCE ONLY. Names and structure will differ in the real codebase.

export type StepState = 'pending' | 'active' | 'done' | 'retrying' | 'failed' | 'not-run' | 'cancelled';
export type RunStatus = 'planned' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface RunEvent {
  runId: string;
  seq: number;
  ts: string;
  type:
    | 'run.planned' | 'step.started' | 'step.internal' | 'step.progress' | 'step.retry'
    | 'step.ended' | 'step.failed' | 'run.cancellable' | 'run.cancelled' | 'run.data'
    | 'run.leftBehind' | 'run.finished';
  [k: string]: unknown;
}

export interface StepFrame {
  id: string;
  state: StepState;
  startedAt?: number;
  ms?: number;
  internal: { name: string; ms?: number; state: 'pending' | 'active' | 'done' }[];
  progress?: { bytesDone?: number; bytesTotal?: number; rateBps?: number; itemsDone?: number; itemsTotal?: number };
  attempt?: { n: number; of: number; reason?: string };
  error?: { internal?: string; code?: string; message: string; resumable: boolean };
}

export interface RunFrame {
  runId: string;
  command?: string;
  status: RunStatus;
  lastSeq: number;
  steps: StepFrame[];
  activeIndex: number;           // -1 when none
  data: Record<string, unknown>; // real values from run.data (guid, networkId, ipRange, routeUrl…)
  cancellable: boolean;
  leftBehind?: { checked: boolean; items: unknown[]; cleanup?: string };
  endState?: string;
  result?: unknown;
  announce?: string;             // one aria-live message per step change
}
