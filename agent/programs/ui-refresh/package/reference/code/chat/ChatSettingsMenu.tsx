// Sketch: one square settings button replaces the "Profile default ▾" (effort) and model dropdowns (decision C14).
// Profile › and Model › are side submenus; older models fold under "Older models (n)".
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

interface Option { value: string; label: string; current?: boolean /* current generation */ }
interface Props {
  profile: string; profiles: Option[]; onProfile: (v: string) => void;
  model: string; models: Option[]; onModel: (v: string) => void;
}

const short = (label: string) => label.replace(/^Claude /, '').replace(/\(Claude /, '(');

export function ChatSettingsMenu({ profile, profiles, onProfile, model, models, onModel }: Props) {
  const { t } = useTranslation('ai');
  const [showOlder, setShowOlder] = useState(false);
  const profileLabel = profiles.find((o) => o.value === profile)?.label ?? '';
  const modelLabel = models.find((o) => o.value === model)?.label ?? '';
  const changed = profile !== profiles[0]?.value || model !== models[0]?.value;
  const visibleModels = showOlder ? models : models.filter((o, i) => i === 0 || o.current || o.value === model);
  const olderCount = models.length - visibleModels.length;

  return (
    <DropdownMenu onOpenChange={(open) => !open && setShowOlder(false)}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={t('settings.aria', { profile: profileLabel, model: modelLabel })}
          title={t('settings.aria', { profile: profileLabel, model: modelLabel })}>
          <SlidersHorizontal />
          {changed && <span aria-hidden className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-primary" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-56">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex-1">{t('settings.profile')}</span>
            <span className="text-xs text-muted-foreground">{short(profileLabel)}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={profile} onValueChange={onProfile}>
              {profiles.map((o) => <DropdownMenuRadioItem key={o.value} value={o.value}>{short(o.label)}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex-1">{t('settings.model')}</span>
            <span className="text-xs text-muted-foreground">{short(modelLabel)}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-[--radix-dropdown-menu-content-available-height] overflow-y-auto">
            <DropdownMenuRadioGroup value={model} onValueChange={onModel}>
              {visibleModels.map((o) => <DropdownMenuRadioItem key={o.value} value={o.value}>{short(o.label)}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
            {olderCount > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setShowOlder(true); }}>
                  {t('settings.olderModels', { count: olderCount })}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('settings.approvalsNote')}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
// Note: the model <select> values carry a "\u0000" prefix today (finding F10) – normalise before comparing.
// Note: replace the arbitrary max-h value with the Radix CSS variable via a utility class if SU8a forbids arbitrary values.
