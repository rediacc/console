/**
 * The backup tab's two closing proofs, drawn by the site over the settled backup picture (round 3, item 4: the
 * last three steps showed the same "Succeeded" frame). `noDelete`: a struck-out "Delete" arrow from the machine
 * to the store, "Machines can't delete" (uploads are create-only). `readBack`: an arrow back from the store to a
 * tick, the snapshot read back and checked. Paints from the portal tokens; a picture with its words in HTML.
 *
 * The arrows span the picture's width: the machine's changed cells on the left, the encrypted store on the right
 * (the package's backup-vault family).
 *
 * Colours are the visual kit's roles (live.css .lv-proof); strokes are the kit's (`STROKE`), drawn at their own
 * width whatever the picture's scale (non-scaling), so the arrows read as objects and the strike and tick as marks.
 */
import { STROKE } from '@rediacc/account-ui/visual-kit/tokens';

const OBJECT = { strokeWidth: STROKE.object, vectorEffect: 'non-scaling-stroke' } as const;
const MARK = { strokeWidth: STROKE.mark, vectorEffect: 'non-scaling-stroke' } as const;

export type BackupProofKind = 'noDelete' | 'readBack';

export interface BackupProofLabels {
  noDelete: string;
  delete: string;
  readBack: string;
}

export function BackupProof({
  kind,
  labels,
}: {
  kind: BackupProofKind;
  labels: BackupProofLabels;
}) {
  return (
    <div className="lv-proof" data-proof={kind} aria-hidden="true">
      <svg className="lv-proof__art" viewBox="0 0 360 40" width="100%" height="28" fill="none">
        {kind === 'noDelete' ? (
          <>
            <path className="lv-proof__line" d="M60 20H292" {...OBJECT} />
            <path className="lv-proof__line" d="M284 13l9 7-9 7" {...OBJECT} />
            <path className="lv-proof__strike" d="M150 6l60 28M210 6l-60 28" {...MARK} />
          </>
        ) : (
          <>
            <path className="lv-proof__line lv-proof__line--ok" d="M300 20H80" {...OBJECT} />
            <path className="lv-proof__line lv-proof__line--ok" d="M88 13l-9 7 9 7" {...OBJECT} />
            <circle className="lv-proof__tick-bg" cx="52" cy="20" r="13" {...OBJECT} />
            <path className="lv-proof__tick" d="M45 20l5 5 9-10" {...MARK} />
          </>
        )}
      </svg>
      <p className="lv-proof__label">
        {kind === 'noDelete' ? (
          <>
            <s className="lv-proof__struck">{labels.delete}</s> {labels.noDelete}
          </>
        ) : (
          labels.readBack
        )}
      </p>
    </div>
  );
}
