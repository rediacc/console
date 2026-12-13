/**
 * The locked config at the start of the hero chat: the portal's locked notice in its compact look (a lock, "The
 * config is locked." and what unlocking shows on the AI page, configStorage `lockedStatus` and
 * `lockedRevealsAi`) over the portal's own unlock choice (@rediacc/account-ui UnlockChoiceView, passkey first).
 * The portal's chat sends nothing while the config is locked, so the demo unlocks before the first question.
 *
 * Display only: no handler is passed, the block is inert and hidden from assistive technology, and nothing
 * behind it can unlock anything. The passkey moment (PasskeyMoment.tsx) presses its passkey button, found by
 * `UNLOCK_TARGET`; `busy` shows the button's waiting label while the passkey sheet is up.
 */
import { UnlockChoiceView } from '@rediacc/account-ui/approvals/UnlockChoiceView';
import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ID = 'lv-unlock';

/** The passkey button the pointer presses. */
export const UNLOCK_TARGET = `[data-testid="${ID}-passkey"]`;

export function UnlockGate({ busy }: { busy: boolean }) {
  const { t } = useTranslation('configStorage');
  return (
    <div className="lv-unlock" aria-hidden="true" inert data-unlock-gate>
      <div className="lv-unlock__card">
        <span className="lv-unlock__icon">
          <Lock aria-hidden="true" />
        </span>
        <p className="lv-unlock__title">{t('lockedStatus')}</p>
        <p className="lv-unlock__line">{t('lockedRevealsAi')}</p>
        <UnlockChoiceView
          idPrefix={ID}
          mode="passkey"
          passkey="available"
          hasRecovery
          busy={busy}
          busyMethod={busy ? 'passkey' : null}
          value=""
          autoFocusRecovery={false}
        />
      </div>
    </div>
  );
}
