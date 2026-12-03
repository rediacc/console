// REFERENCE ONLY. A framework sketch (React-style). Use the app's real components, tokens and i18n.
// Renders the shared step list from a RunFrame plus the command spec. No innerHTML (the console uses Trusted Types).

import type { RunFrame, StepFrame } from './types';

type StepSpec = { id: string; title: string; detail?: string; progress?: 'none' | 'bytes' | 'items' };

const MARK: Record<StepFrame['state'], (n: number) => string> = {
  pending: (n) => String(n), active: (n) => String(n), retrying: (n) => String(n),
  done: () => '✓', failed: () => '!', 'not-run': (n) => String(n), cancelled: () => '■',
};

export function StepList({ frame, steps, fill, narrow }: {
  frame: RunFrame;
  steps: StepSpec[];
  fill: (template: string) => string; // fills {placeholders} from spec.data + frame.data; leaves unknowns out, never invents
  narrow: boolean;
}) {
  return (
    <ol className="run-steps" aria-label="Steps">
      {frame.steps.map((s, i) => {
        const spec = steps.find((x) => x.id === s.id);
        const title = fill(spec?.title ?? s.id);
        return (
          <li key={s.id} className={`run-step run-step--${s.state}`} aria-current={s.state === 'active' ? 'step' : undefined}>
            <span className="run-step__mark" aria-hidden="true">{MARK[s.state](i + 1)}</span>
            <span className="run-step__body">
              <span className="run-step__title" style={s.state === 'not-run' ? { textDecoration: 'line-through' } : undefined}>{title}</span>
              <span className="run-step__detail">
                {s.state === 'retrying' && s.attempt ? `attempt ${s.attempt.n} of ${s.attempt.of}` : s.state === 'not-run' ? 'Not run' : fill(spec?.detail ?? '')}
              </span>
              {narrow && s.state === 'active' && spec?.progress === 'bytes' && <MiniProgress p={s.progress} />}
              {s.state === 'failed' && s.error && (
                <span className="run-step__error" role="alert">
                  {s.error.internal ? <b>{s.error.internal}</b> : null} {s.error.message}
                  {/* Retry button: "Retry from here" only when s.error.resumable, otherwise "Retry" (whole command) */}
                </span>
              )}
              <details className="run-step__internal">
                <summary aria-label="Internal steps" />
                {s.internal.map((x) => <div key={x.name}>{x.name} {x.ms !== undefined ? fmtMs(x.ms) : ''}</div>)}
              </details>
            </span>
            <span className="run-step__time">{s.ms !== undefined ? fmtMs(s.ms) : ''}</span>
          </li>
        );
      })}
      {/* aria-live region lives once per card and only reads frame.announce */}
    </ol>
  );
}

function MiniProgress({ p }: { p?: StepFrame['progress'] }) {
  if (!p?.bytesTotal) return <span className="mini-progress mini-progress--indeterminate" aria-hidden="true" />; // no invented numbers
  const pct = Math.min(100, Math.round(((p.bytesDone ?? 0) / p.bytesTotal) * 100));
  return <span className="mini-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ transform: `scaleX(${pct / 100})` }} /></span>;
}

const fmtMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
