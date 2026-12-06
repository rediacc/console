// Sketch: the Theme row in the user menu (NavUser), built exactly like the Language row.
// Replaces the Light/Dark/System toggle group, which is deleted (no dual path).
import { useTranslation } from 'react-i18next';
import { Palette } from 'lucide-react';
import {
  DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { DARK_STYLES, LIGHT_STYLES, STYLES, type ThemePreference } from './themes';
import { useThemePreference } from './useThemePreference';

function Swatch({ id }: { id: string }) {
  // Two-tone swatch (background | accent). Colors come from themes.generated.css rules
  // `[data-swatch="<id>"]`, so no hex appears in markup (settings-ui R2 / SU8a).
  return <span aria-hidden data-swatch={id} className="size-4 shrink-0 rounded-sm border" />;
}

export function ThemeSubmenu() {
  const { t } = useTranslation('common');
  const [value, setValue] = useThemePreference();
  const current = STYLES.find((s) => s.id === value)?.label ?? t(`theme.${value}`);

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Palette />
        <span className="flex-1">{t('theme.title')}</span>
        <span className="text-xs text-muted-foreground">{current}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-52">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => setValue(v as ThemePreference)}>
          <DropdownMenuRadioItem value="system">
            <Swatch id="system" /> {t('theme.system')}
            <span className="ms-auto text-xs text-muted-foreground">{t('theme.auto')}</span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light"><Swatch id="light" /> {t('theme.light')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark"><Swatch id="dark" /> {t('theme.dark')}</DropdownMenuRadioItem>

          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs text-muted-foreground">{t('theme.darkStyles')}</DropdownMenuLabel>
          {DARK_STYLES.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id}><Swatch id={s.id} /> {s.label}</DropdownMenuRadioItem>
          ))}

          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs text-muted-foreground">{t('theme.lightStyles')}</DropdownMenuLabel>
          {LIGHT_STYLES.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id}><Swatch id={s.id} /> {s.label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
