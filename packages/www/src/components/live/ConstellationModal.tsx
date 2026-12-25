/**
 * The solution map's modal (operator decision 2026-12-16, "video first, everywhere"): a plain click on a solution
 * node of SolutionConstellation.astro opens it, centred and large (a full-screen sheet on phones), over a map that
 * keeps its size. The click logic and the history handling live in solution-pages/constellation-modal.ts; this
 * file is the modal itself, mounted lazily on the first click (constellation-modal-mount.tsx).
 *
 * Built on the site's one Overlay (focus trap, Esc, scroll lock, the ARIA dialog contract). Two views:
 * - video: the solution's intro video, large and 16:9, poster first, started by the opening click (with sound if
 *   allowed, else muted with an unmute control; under reduced motion the poster with the player's own play
 *   control). It is the site's own video player (TutorialVideoPlayer, built by tutorial-video-mount.ts as the
 *   video theater builds it), loaded on demand.
 * - app: the solution's sample chat at desktop size (ConstellationPlayer.tsx), the same chat the home player
 *   plays.
 * Under the view, the map's blurb and the chat's "Also useful when" line, then "See it in the app" (or "Watch the
 * video" from the app) and "Read the full solution". A solution without a video opens on the app and offers no
 * video; one without a chat offers no app.
 *
 * Picture-in-picture (utils/picture-in-picture.ts): entering it suspends the modal (Overlay's `suspended`: hidden,
 * page unlocked, focus on the node) while the video floats; "back to tab" reopens it, closing the floating window
 * closes it for good (tracked as the close button is), and closing the modal any other way (the browser's Back,
 * another node) exits picture-in-picture. Firefox opens picture-in-picture in ways the modal never hears about, so
 * there the stage asks for the player with picture-in-picture off (`data-pip`): `disablepictureinpicture` on its
 * <video> and no PiP button.
 */
import type { UiResources } from '@rediacc/account-ui/i18n';
import { useEffect, useRef, useState } from 'react';
import { mountPlayers, whenVideoAppears } from '../../scripts/tutorial-video-mount';
import { dialogPipMode, exitPip, type PipHandlers, watchPip } from '../../utils/picture-in-picture';
import Overlay from '../Overlay';
import type { ModalTarget, ModalView } from '../solution-pages/constellation-modal';
import { ConstellationPlayer, type PlayerPageData, type PlayerVideo } from './ConstellationPlayer';
import { autoplays, playWithSound, prefersReducedMotion } from './modal-video';

/** The <video> the player built in `box`, once it exists. */
const videoIn = (box: HTMLElement | null) => box?.querySelector('video') ?? null;

interface IntroVideoProps {
  video: PlayerVideo;
  title: string;
  lang: string;
  /** The video view shows: leaving it pauses the video, coming back resumes it. */
  active: boolean;
  labels: PlayerPageData['labels'];
  /** The modal's moves when the video enters or leaves picture-in-picture. */
  pip: PipHandlers;
}

function IntroVideo({ video, title, lang, active, labels, pip }: IntroVideoProps) {
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  // Read when the player arrives, which can be after the visitor switched to the app.
  const activeRef = useRef<boolean>(active);
  const wasPlaying = useRef<boolean>(false);
  // Read when the event comes, so the listener is bound once.
  const pipRef = useRef<PipHandlers>(pip);
  pipRef.current = pip;
  // Off in Firefox, whose own picture-in-picture entries the modal cannot follow (utils/picture-in-picture.ts). Read once: the player is built from the stage's attributes on mount.
  const [pipMode] = useState(() => dialogPipMode(document));

  // The site's player (tutorial-video-mount.ts, the one the video theater builds), built on the stage from its data attributes; its chunk and stylesheets load now.
  // It starts on its own unless the visitor asked for reduced motion, where its own play control over the poster starts it. Closing pauses it, and brings it back from picture-in-picture.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let live = true;
    const unwatch = watchPip(stage, document, {
      suspend: () => pipRef.current.suspend(),
      reopen: () => pipRef.current.reopen(),
      close: () => pipRef.current.close(),
    });
    void mountPlayers([stage])
      .then(() => whenVideoAppears(stage))
      .then((el) => {
        if (!live || !el) return;
        setReady(true);
        if (activeRef.current && autoplays(prefersReducedMotion()))
          void playWithSound(el).then((how) => setMuted(how === 'muted'));
      });
    return () => {
      live = false;
      unwatch();
      videoIn(stage)?.pause();
      void exitPip(document, stage);
    };
  }, []);

  // Leaving for the app pauses the video; coming back resumes it if it was playing.
  useEffect(() => {
    activeRef.current = active;
    const el = videoIn(stageRef.current);
    if (!el) return;
    if (!active) {
      wasPlaying.current = !el.paused;
      el.pause();
    } else if (wasPlaying.current) el.play().catch(() => undefined);
  }, [active]);

  return (
    <div className="cxm__video">
      <div
        ref={stageRef}
        className="cxm__stage"
        data-video-src={video.mp4}
        data-poster-src={video.poster}
        data-title={title}
        data-lang={lang}
        data-pip={pipMode}
      />
      {!ready && (
        <img
          className="cxm__poster"
          src={video.poster}
          alt=""
          role="presentation"
          decoding="async"
        />
      )}
      {muted && (
        <button
          type="button"
          className="cxm__unmute"
          data-track="demo_control"
          data-track-action="unmute"
          onClick={() => {
            const el = videoIn(stageRef.current);
            if (el) el.muted = false;
            setMuted(false);
          }}
        >
          {labels.unmute}
        </button>
      )}
    </div>
  );
}

/** The close button's analytics label, also sent when closing the picture-in-picture window closes the modal. */
const CLOSE_TRACK_LABEL = 'constellation-modal-close';

/** The view to switch to from `view`, when the solution has it. One button switches both ways. */
const otherView = (view: ModalView, video: boolean, chat: boolean): ModalView | false =>
  view === 'video' ? chat && 'app' : video && 'video';

/** The map's blurb and the chat's "Also useful when" line, under the view. */
function Explanation({
  blurb,
  label,
  alsoWhen,
}: {
  blurb: string;
  label: string;
  alsoWhen?: string;
}) {
  return (
    <div className="cxm__text">
      {blurb && <p>{blurb}</p>}
      {alsoWhen && (
        <p className="cxm__also">
          <span>{label}</span> {alsoWhen}
        </p>
      )}
    </div>
  );
}

export interface ConstellationModalProps {
  data: PlayerPageData;
  resources: UiResources;
  target: ModalTarget;
  /** The view it opens on (constellation-modal.ts firstView). */
  view: ModalView;
  onClose: () => void;
}

export function ConstellationModal({
  data,
  resources,
  target,
  view: first,
  onClose,
}: ConstellationModalProps) {
  const video = data.videos[target.slug];
  const chat = data.chats[target.slug];
  const [view, setView] = useState<ModalView>(video ? first : 'app');
  // The video floats in picture-in-picture and the modal steps aside.
  const [suspended, setSuspended] = useState(false);
  const suspendedRef = useRef<boolean>(false);
  const suspend = (next: boolean) => {
    suspendedRef.current = next;
    setSuspended(next);
  };
  const pip: PipHandlers = {
    suspend: () => suspend(true),
    reopen: () => {
      if (suspendedRef.current) suspend(false);
    },
    // The visitor closed the floating window: closed for good, and counted as the close button counts.
    close: () => {
      if (!suspendedRef.current) return;
      window.plausible?.('cta_click', { props: { label: CLOSE_TRACK_LABEL } });
      onClose();
    },
  };
  // One button switches both ways, so focus stays on it.
  const other = otherView(view, Boolean(video), Boolean(chat));
  const { labels } = data;

  return (
    <Overlay
      open
      onClose={onClose}
      label={target.label}
      title={target.label}
      description={target.category || undefined}
      closeLabel={labels.close}
      align="center"
      panelClassName="cxm"
      closeTrackLabel={CLOSE_TRACK_LABEL}
      suspended={suspended}
    >
      <div className="cxm__body" data-cxm-view={view}>
        {video && (
          <div className="cxm__view" hidden={view !== 'video'}>
            <IntroVideo
              video={video}
              title={target.label}
              lang={data.lang}
              active={view === 'video'}
              labels={labels}
              pip={pip}
            />
          </div>
        )}
        {view === 'app' && chat && (
          <ConstellationPlayer data={data} resources={resources} solution={target} loaded={chat} />
        )}
        <Explanation
          blurb={target.blurb}
          label={labels.alsoWhen}
          alsoWhen={chat?.chat.intent?.alsoWhen}
        />
        <div className="cxm__actions">
          {other && (
            <button
              type="button"
              className={other === 'app' ? 'btn btn--primary' : 'btn btn--secondary'}
              onClick={() => setView(other)}
              data-track="cta_click"
              data-track-label={`constellation-modal-${other}`}
              data-track-dest={target.slug}
            >
              {other === 'app' ? labels.seeInApp : labels.watchVideo}
            </button>
          )}
          <a
            className="btn btn--secondary"
            href={target.href}
            data-track="cta_click"
            data-track-label="constellation-modal-read"
            data-track-dest={target.slug}
          >
            {labels.readFull}
            <span className="link-arrow" aria-hidden="true">
              →
            </span>
          </a>
        </div>
      </div>
    </Overlay>
  );
}
