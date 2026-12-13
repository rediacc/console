/**
 * The approve button under a held command row of the live chat demo: the portal's own passkey approval button
 * (@rediacc/account-ui ApprovalTapView, the look the portal's ApprovalTap renders), with its console strings
 * (`approvals.tapButton`, and `approvals.tapWaiting` while `busy`). Display only: it gets no `onTap`, sits in an
 * inert wrapper hidden from assistive technology, and nothing behind it can reach an approval endpoint (the
 * package has no such code). The passkey moment (PasskeyMoment.tsx) finds it by `data-approve-target`.
 */
import { ApprovalTapView } from '@rediacc/account-ui/approvals/ApprovalTapView';

export function ApproveButtonSlot({ busy = false }: { busy?: boolean }) {
  return (
    <div className="lv-approve" aria-hidden="true" inert>
      <span className="lv-approve__target" data-approve-target>
        <ApprovalTapView busy={busy} testId="lv-approval-tap" />
      </span>
    </div>
  );
}
