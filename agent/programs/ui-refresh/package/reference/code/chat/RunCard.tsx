// Sketch: the run card after the change (docs/04-chat-run-card.md).
// Replaces the header with the repeated question + "Ask", the always-on timing bar + legend, and the output chevron.
// Reuses: StepList (RA12), StepTimingPanel (the existing "Step timings" dialog), RunAnimation host (RA12/RA-SPEC),
// DataTable (SU3), StatusBadge (SU5). Adapt names/props to the real components.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, PieChart } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { StepList } from '@/components/console/StepList';
import { StepTimingPanel } from '@/components/console/StepTimingPanel';
import { RunAnimation } from '@/components/console/animations/RunAnimation';
import { ResultView } from './ResultView'; // picks a renderer by result shape (table → DataTable with per-type columns, value, text)
import { formatDuration } from '@/lib/format-date';
import type { RunView } from '@/lib/run-timeline/types';

type Tab = 'result' | 'steps' | 'output';

/** Decision C10/C11: failures open on Steps, running shows the animation in Result. */
export function defaultTab(run: RunView): Tab {
  return run.state === 'failed' || run.state === 'retrying' || run.state === 'cancelled' ? 'steps' : 'result';
}

export function RunCard({ run }: { run: RunView }) {
  const { t } = useTranslation('console');
  const [tab, setTab] = useState<Tab>(() => defaultTab(run));
  const [timingsOpen, setTimingsOpen] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const output = run.output; // { text: string; complete: boolean } – complete=false when only the tail survived (finding F2)

  const copyLabel = useMemo(() => {
    if (copied === 'ok') return t('run.copied');
    if (copied === 'fail') return t('run.copyFailed');
    return output?.complete === false ? t('run.copyPartial') : t('run.copy');
  }, [copied, output?.complete, t]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(output?.text ?? ''); setCopied('ok'); } catch { setCopied('fail'); }
    window.setTimeout(() => setCopied('idle'), 1500);
  };

  return (
    <section className="rounded-lg border p-3" aria-label={run.command}>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate font-mono text-xs">{run.command}</code>
        <StatusBadge tone={run.tone}>{t(`run.state.${run.state}`)}</StatusBadge>
        {run.rowCount != null && <span className="text-xs text-muted-foreground">{t('run.rows', { count: run.rowCount })}</span>}
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-2">
        <div className="flex items-center gap-1 border-b">
          <TabsList variant="underline">
            <TabsTrigger value="result">{t('run.tab.result')}</TabsTrigger>
            <TabsTrigger value="steps">
              {run.totalMs != null ? t('run.tab.stepsWithTime', { time: formatDuration(run.totalMs) }) : t('run.tab.steps')}
            </TabsTrigger>
            <TabsTrigger value="output">{t('run.tab.output')}</TabsTrigger>
          </TabsList>
          <div className="ms-auto flex items-center gap-1">
            {tab === 'output' && output && (
              <Button variant="ghost" size="sm" onClick={copy}
                aria-label={output.complete ? t('run.copyAria') : t('run.copyPartialAria')}
                title={output.complete ? undefined : t('run.copyPartialHint')}>
                <Copy /> {copyLabel}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setTimingsOpen(true)} aria-haspopup="dialog"
              aria-label={t('run.breakdownAria')}>
              <PieChart /> {t('run.breakdown')}
            </Button>
          </div>
        </div>

        <TabsContent value="result">
          {run.state === 'running' ? <RunAnimation run={run} /> : <ResultView run={run} />}
        </TabsContent>
        <TabsContent value="steps">
          {/* State colours from state tokens; bars one neutral token (finding F3). No legend. */}
          <StepList steps={run.steps} focusFailed={run.state === 'failed'} />
        </TabsContent>
        <TabsContent value="output">
          <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs">{output?.text}</pre>
        </TabsContent>
      </Tabs>

      <StepTimingPanel open={timingsOpen} onOpenChange={setTimingsOpen} run={run} /* Timeline · By place · Steps */ />
    </section>
  );
}

/** Decision C2: an older succeeded run folds to one line when a newer run starts (never on a timer, never on failure). */
export function RunCardFolded({ run, onExpand }: { run: RunView; onExpand: () => void }) {
  const { t } = useTranslation('console');
  return (
    <button type="button" onClick={onExpand} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm hover:bg-accent">
      <span className="min-w-0 flex-1 truncate">{run.summaryLine /* e.g. "mail:falcon created on hostinger · stopped · 0 B copied · 8.5 s" */}</span>
      <span className="text-xs text-muted-foreground">{t('run.show')}</span>
    </button>
  );
}
