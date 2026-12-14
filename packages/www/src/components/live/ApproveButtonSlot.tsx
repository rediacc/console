/**
 * The approve button under a held command row of the live chat demo: the portal's own passkey approval button
 * (@rediacc/account-ui ApprovalTapView, the look the portal's ApprovalTap renders), with its console strings
 * (`approvals.tapButton`, and `approvals.tapWaiting` while `busy`). Display only: it gets no `onTap`, sits in an
 * inert wrapper hidden from assistive technology, and nothing behind it can reach an approval endpoint (the
 * package has no such code). The passkey moment (PasskeyMoment.tsx) finds it by `data-approve-target`.
 *
 * `click`: a caution command on a fork or on no repo, which waits in Ask mode for one plain approval and no passkey
 * (packages/cli/src/services/ai/autonomy.ts cautionHold; the portal's batch approve card, aiTimeline
 * `batchApprove`): a plain button, never a fingerprint.
 */
import { ApprovalTapView } from '@rediacc/account-ui/approvals/ApprovalTapView';
import { buttonLook } from '@rediacc/account-ui/approvals/looks';
import { useTranslation } from 'react-i18next';

export function ApproveButtonSlot({ busy = false, click }: { busy?: boolean; click?: boolean }) {
  const { t } = useTranslation('aiTimeline');
  return (
    <div className="lv-approve" aria-hidden="true" inert>
      <span className="lv-approve__target" data-approve-target>
        {click ? (
          <button type="button" className={buttonLook()} data-testid="lv-approve-click">
            {t('batchApprove')}
          </button>
        ) : (
          <ApprovalTapView busy={busy} testId="lv-approval-tap" />
        )}
      </span>
    </div>
  );
}
