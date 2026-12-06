// Sketch: "Install app" moves from the floating box (sw/InstallPrompt.tsx) into the user menu (decision A3).
// Rendered only while the browser offers installation. Selecting it calls prompt() within the same user gesture.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: BeforeInstallPromptEvent | null = null;
const subscribers = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; subscribers.forEach((s) => s()); });
  window.addEventListener('appinstalled', () => { deferred = null; subscribers.forEach((s) => s()); });
}

export function useInstallPrompt() {
  const [available, setAvailable] = useState(() => deferred != null);
  useEffect(() => { const s = () => setAvailable(deferred != null); subscribers.add(s); return () => { subscribers.delete(s); }; }, []);
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null; subscribers.forEach((s) => s());
  };
  return { available, install };
}

export function InstallAppMenuItem() {
  const { t } = useTranslation('common');
  const { available, install } = useInstallPrompt();
  if (!available) return null;
  return (
    <DropdownMenuItem onSelect={() => { void install(); }}>
      <Download /> {t('installApp')}
    </DropdownMenuItem>
  );
}
// In NavUser: place <InstallAppMenuItem /> right above "Sign out". Delete the floating InstallPrompt box.
