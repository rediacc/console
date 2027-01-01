// Sketch: one "● v1321" chip replaces "🔒 Org config · v1321" + "🔒 Lock config" (decision A4).
// Filled dot = unlocked (--success), hollow = locked. The popover holds the status and the lock action.
// NOT tested live (browser connection dropped). Wire `locked`, `version`, `autoLockNote`, `lock`, `unlock`
// to whatever ConfigUnlock / the header use today.
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export function ConfigChip({ version, locked, autoLockNote, lock, unlock }: {
  version: string; locked: boolean; autoLockNote: string; lock: () => void; unlock: () => void;
}) {
  const { t } = useTranslation('console');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 rounded-full px-2.5 text-xs tabular-nums text-muted-foreground"
          aria-label={t(locked ? 'config.chipLocked' : 'config.chipUnlocked', { version })}>
          <span aria-hidden className={locked ? 'size-2 rounded-full border border-muted-foreground' : 'size-2 rounded-full bg-success'} />
          {version}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-3 text-sm">
        <p className="font-semibold">{t('config.title', { version })}</p>
        <p className="mb-2 text-xs text-muted-foreground">{locked ? t('config.locked') : t('config.unlockedNote', { note: autoLockNote })}</p>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={locked ? unlock : lock}>
          {locked ? t('config.unlock') : t('config.lockNow')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
