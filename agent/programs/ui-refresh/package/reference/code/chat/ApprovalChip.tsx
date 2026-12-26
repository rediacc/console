// Sketch: approvals (decision C13). The prompt in the chat offers Allow once / Always here / Deny.
// After "Always here", this chip sits next to the settings button and lists what is auto-approved.
// Not previewed (no approval data in the session). Wire to the real conversation approval store.
import { useTranslation } from 'react-i18next';
import { ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface AutoApproval { id: string; command: string /* e.g. "repo up" */; scope: 'conversation' }

export function ApprovalChip({ items, onRevoke, onRevokeAll }: {
  items: AutoApproval[]; onRevoke: (id: string) => void; onRevokeAll: () => void;
}) {
  const { t } = useTranslation('ai');
  if (items.length === 0) return null; // the chip only exists while something is auto-approved
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-6 rounded-full px-2 text-xs">
          <ShieldCheck /> {t('approvals.chip', { count: items.length })}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-72 p-2">
        <p className="px-1 pb-1 text-xs text-muted-foreground">{t('approvals.listTitle')}</p>
        <ul className="space-y-1">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-accent">
              <code className="min-w-0 flex-1 truncate font-mono text-xs">{a.command}</code>
              <Button variant="ghost" size="icon" className="size-6" onClick={() => onRevoke(a.id)}
                aria-label={t('approvals.revoke', { command: a.command })}><X /></Button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="mt-1 w-full justify-start" onClick={onRevokeAll}>{t('approvals.revokeAll')}</Button>
      </PopoverContent>
    </Popover>
  );
}
// The always-visible "Remember approvals of this command in this conversation" row is deleted,
// and no approval UI appears for read-only commands (finding F8).
