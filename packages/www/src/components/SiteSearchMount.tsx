import React, { useCallback, useEffect, useState } from 'react';
import type { Language } from '../i18n/types';
import SearchModal from './SearchModal';

interface SiteSearchMountProps {
  /** Locale from BaseLayout; authoritative on the server. */
  lang: Language;
}

/**
 * Headless island for the site-wide search modal, the sibling of DocsSearchMount. The header is server-rendered
 * HTML now (SiteNav.astro), so the modal's open state lives here: the header's search buttons and the Cmd/Ctrl+K
 * hotkey (public/scripts/search-hotkey.js) both dispatch the one global event, and the docs-scoped modal closes on
 * that same event, so the two are never open together.
 */
const SiteSearchMount: React.FC<SiteSearchMountProps> = ({ lang }) => {
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    const eventName =
      (window as unknown as { SEARCH_HOTKEY_EVENT?: string }).SEARCH_HOTKEY_EVENT ?? 'search:open';
    const open = () => setIsOpen(true);
    document.addEventListener(eventName, open);
    return () => document.removeEventListener(eventName, open);
  }, []);

  return <SearchModal lang={lang} isOpen={isOpen} onClose={close} />;
};

export default SiteSearchMount;
