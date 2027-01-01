// Sketch: merged columns for `machine status <m> --repositories` on the shared DataTable (SU3).
// Keep per-result-type column sets as data next to the command's contract/overlay entry – no .tsx names a command
// (console rule); ResultView resolves the column set by the result's declared shape.
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@/components/data-table/types';
import { formatBytes } from '@/lib/format-bytes'; // one unit, one source (finding F6; SU7 decided the unit)

export interface RepoRow {
  name: string;
  fork: boolean;
  mounted: boolean;
  docker: boolean;
  containers: number;
  usedBytes: number | null;
  sizeBytes: number;
}

export const NEAR_FULL = 0.7; // decision C8: highlight at >= 70 %

export function useRepoStatusColumns(): ColumnDef<RepoRow>[] {
  const { t } = useTranslation('console');
  return [
    {
      id: 'repo', header: t('repos.col.repo'), minWidth: 160,
      cell: (r) => (
        <span data-run-kind={r.fork ? 'fork' : 'original'} className="font-medium">
          <span data-run-name>{r.name}</span>
        </span>
      ),
    },
    {
      id: 'state', header: t('repos.col.state'), nowrap: true,
      cell: (r) =>
        r.containers > 0 ? (
          <span><Dot tone="success" /> <b className="font-medium">{t('repos.state.running')}</b> · {t('repos.containers', { count: r.containers })}</span>
        ) : r.mounted && r.docker ? (
          <span className="text-muted-foreground"><Dot tone="muted" /> {t('repos.state.idle')}</span>
        ) : (
          <span className="text-muted-foreground"><Dot tone="hollow" /> {r.fork ? t('repos.state.forkNotMounted') : t('repos.state.notMounted')}</span>
        ),
    },
    {
      id: 'used', header: t('repos.col.used'), align: 'end', nowrap: true,
      cell: (r) => {
        const pct = r.usedBytes == null ? null : r.usedBytes / r.sizeBytes;
        const near = pct != null && pct >= NEAR_FULL;
        return (
          <span className="inline-flex items-center gap-2 tabular-nums">
            <Meter value={pct} tone={near ? 'warning' : 'neutral'} />
            {r.usedBytes == null ? `— / ${formatBytes(r.sizeBytes)}` : `${formatBytes(r.usedBytes)} / ${formatBytes(r.sizeBytes)} · `}
            {pct != null && <span className={near ? 'font-semibold text-warning' : undefined}>{Math.round(pct * 100)}%</span>}
          </span>
        );
      },
    },
  ];
}

// Small presentational helpers (tokens only). Prefer existing primitives if SU5 provides them.
function Dot({ tone }: { tone: 'success' | 'muted' | 'hollow' }) {
  const cls = tone === 'success' ? 'bg-success' : tone === 'muted' ? 'bg-muted-foreground' : 'border border-muted-foreground';
  return <span aria-hidden className={`inline-block size-2 rounded-full align-middle ${cls}`} />;
}
function Meter({ value, tone }: { value: number | null; tone: 'warning' | 'neutral' }) {
  return (
    <span aria-hidden className="inline-block h-1.5 w-14 overflow-hidden rounded-full bg-muted">
      {value != null && <span className={`block h-full ${tone === 'warning' ? 'bg-warning' : 'bg-muted-foreground'}`} style={{ width: `${Math.min(100, value * 100)}%` }} />}
    </span>
  );
}
