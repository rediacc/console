/**
 * A sample chat with a question card, told as a story (PLAN-question-cards Step 3): LiveChatDemo.tsx's `LiveChat`
 * playing one PATH of the chat at a time (question-path.ts), with the portal's card (@rediacc/account-ui
 * QuestionCardView) docked above the chat bar while it asks. Loaded lazily (question-chat-lazy.ts): none of this
 * is in the player's first JavaScript.
 *
 * The beats: the question types and the reply that asks grows as before; then the card docks above the bar (the
 * bar, docked as under a conversation, reads the portal's "Or reply directly") at full contrast at once, with the
 * cue "Your turn: pick an answer" on it, and waits, with no "Running" state, for the reading time of the question
 * and its options (at least 5 s). The VISITOR picks: a click on an option, or its number key, plays that answer's
 * path to its end (and plays on if autoplay was paused by a step). Nobody picks: the cue says the demo answers
 * ("Picking the recommended answer"), then the simulated pointer (the passkey moment's pointer and press, live.css
 * .lv-moment) glides to the recommended option and clicks it; on the backup chat the simulated person instead
 * types its own order into "Something else" ("Typing a different answer") and submits it. No countdown shows: the
 * product has none, its "Recommended" mark is what shows. The card then leaves and the person's message shows as
 * the portal's answered record ("Asked: ... / Answered: ...", at full contrast), and the answer's run plays, with
 * its own captions, step dots, run pictures, summary card and "Result" line.
 *
 * Until the answer, the step control shows the steps so far and "Step 2" without a total (the path's length
 * depends on the answer); from the answer on, the dots of the whole path and "Step 3 of 8".
 *
 * "Something else" is a picture of the field: on the backup chat a click on it starts the scripted order; elsewhere
 * it is disabled with a tooltip that says the demo plays the options shown. Skip and close are left out on the
 * site (live.css): the demo has no path for them.
 *
 * Stepping back to the card's caption shows the card unanswered again, so the visitor can pick again; a new play,
 * a recent or a chat switch starts unanswered. Under prefers-reduced-motion nothing moves: the chat opens on the
 * card with the recommended option marked, and a pick shows that answer's end frame.
 */
import { ChatBarView } from '@rediacc/account-ui/chat/ChatBarView';
import { QuestionCardView } from '@rediacc/account-ui/chat/QuestionCardView';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatRun } from './ChatRunReplay';
import type { ChatHost } from './chat-host';
import {
  type ChatNotes,
  type DockContext,
  LiveChat,
  type LiveChat as LiveChatData,
  type LiveChatDemoProps,
} from './LiveChatDemo';
import type { LivePlan } from './live-sequence';
import {
  type AskFrame,
  askAtOf,
  askBeatOf,
  askPlanOf,
  defaultBranchOf,
  IDLE_ACT,
  openCaptionsOf,
  optionAtKey,
  optionBranchesOf,
  type PickAct,
  pathChatOf,
  pathFramesOf,
  pickedStateOf,
  pickingMsOf,
  pickScript,
  recommendedIndexOf,
  runScript,
  typesOrder,
} from './question-path';
import type { CardWords } from './step-captions';

export type QuestionChatProps = Omit<LiveChatDemoProps, 'lang' | 'resources'> & { host?: ChatHost };

/** The path's notes under the chat's id: the chat's own (the check row's line) and the answer's summary card. */
function pathNotesOf(
  notes: QuestionChatProps['notes'],
  id: string | undefined,
  branch: string | undefined
): QuestionChatProps['notes'] {
  if (!notes || !id) return notes;
  return { ...notes, [id]: { ...notes[id], ...notes[`${id}/${branch}`] } as ChatNotes };
}

/**
 * The path's run pictures keyed by the row each plays under (`<chat id>/<call id>`, LiveChatDemo.tsx): the
 * trunk's (key `<chat id>`) and the answer's (key `<chat id>/<branch id>`, player-chats.ts).
 */
function pathRunsOf(
  runs: QuestionChatProps['runs'],
  id: string | undefined,
  branch: string | undefined
): Record<string, ChatRun> | undefined {
  if (!runs || !id) return undefined;
  const out: Record<string, ChatRun> = {};
  for (const run of [runs[id], runs[`${id}/${branch}`]]) if (run?.at) out[`${id}/${run.at}`] = run;
  return out;
}

export default function QuestionChat(props: QuestionChatProps) {
  const { chats: templates, captions, cues, notes, runs, placeholder, caption } = props;
  const template = templates[0];
  const [choice, setChoice] = useState<string | undefined>(undefined);
  // Before the answer (the play starts there): the steps so far, no total (openCaptionsOf).
  const [open, setOpen] = useState(true);
  const branch = choice ?? (template ? defaultBranchOf(template) : undefined);
  const chats = useMemo(() => templates.map((c) => pathChatOf(c, branch)), [templates, branch]);
  const nav = branch ? template?.paths?.[branch] : undefined;
  const pathCues = nav?.cues ?? cues;
  const askAt = useMemo(
    () => (template ? askAtOf(pathFramesOf(template, branch)) : -1),
    [template, branch]
  );
  const pathCaptions = useMemo(() => {
    const own = nav && captions ? { ...captions, items: nav.items } : captions;
    return own && open ? openCaptionsOf(own, pathCues, askAt) : own;
  }, [nav, captions, open, pathCues, askAt]);
  const pathNotes = useMemo(
    () => pathNotesOf(notes, template?.id, branch),
    [notes, template, branch]
  );
  const pathRuns = useMemo(() => pathRunsOf(runs, template?.id, branch), [runs, template, branch]);
  const pickingMs = template ? pickingMsOf(template) : 0;
  const decorate = useCallback((plan: LivePlan) => askPlanOf(plan, pickingMs), [pickingMs]);
  const dock = (context: DockContext) =>
    template && (
      <QuestionDock
        context={context}
        chat={template}
        onChoose={setChoice}
        onOpen={setOpen}
        placeholder={placeholder}
        words={captions?.card}
        otherTitle={captions?.card?.otherDemo ?? caption}
      />
    );
  return (
    <LiveChat
      {...props}
      chats={chats}
      {...(pathCaptions ? { captions: pathCaptions } : {})}
      {...(pathCues ? { cues: pathCues } : {})}
      {...(pathNotes ? { notes: pathNotes } : {})}
      {...(pathRuns ? { runs: pathRuns } : {})}
      decorate={decorate}
      dock={dock}
    />
  );
}

/** The simulated pointer's acts on the picking beat (question-path.ts pickScript); idle otherwise. */
function usePickAct(picking: boolean, reduced: boolean, typed: boolean, chars: number): PickAct {
  const [act, setAct] = useState<PickAct>(IDLE_ACT);
  useEffect(() => {
    setAct(IDLE_ACT);
    if (!picking || reduced) return;
    return runScript(pickScript(typed, chars), (step) => setAct((a) => ({ ...a, ...step })));
  }, [picking, reduced, typed, chars]);
  return act;
}

/** The control the pointer aims at, inside the docked card. */
function aimElement(
  card: HTMLElement | null,
  aim: PickAct['aim'],
  option: number
): HTMLElement | null {
  if (!card || !aim) return null;
  if (aim === 'option')
    return card.querySelectorAll<HTMLElement>('[data-testid="ai-question-option"]')[option] ?? null;
  const id = aim === 'other' ? 'ai-question-other' : 'ai-question-submit';
  return card.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/**
 * The passkey moment's arrow and ripple (PasskeyMoment.tsx, the same live.css look), over the docked card: it
 * starts at the lower right and glides to the control `aim` names. A picture: hidden from assistive technology.
 */
function PickPointer({
  cardRef,
  act,
  option,
}: {
  cardRef: RefObject<HTMLDivElement | null>;
  act: PickAct;
  option: number;
}) {
  const pointerRef = useRef<HTMLSpanElement>(null);
  // The place is set on the element (the site allows no inline style attribute); the glide is a CSS transition.
  useLayoutEffect(() => {
    const el = pointerRef.current;
    const card = cardRef.current;
    if (!el || !card) return;
    const target = aimElement(card, act.aim, option);
    const box = card.getBoundingClientRect();
    const r = target?.getBoundingClientRect();
    el.style.setProperty('--lv-pointer-x', r ? `${r.left - box.left + r.width * 0.3}px` : '88%');
    el.style.setProperty('--lv-pointer-y', r ? `${r.top - box.top + r.height * 0.55}px` : '92%');
  }, [cardRef, act.aim, option]);
  return (
    <div className="lv-moment" aria-hidden="true" data-pick-pointer={act.aim ?? 'origin'}>
      <span ref={pointerRef} className="lv-moment__pointer" data-pressing={act.pressing}>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M5 3l14 8-6.2 1.6L10 19z" />
        </svg>
        {act.pressing && <span className="lv-moment__ripple" />}
      </span>
    </div>
  );
}

/** The option a key event picks: a number key, not typed into a field nor with a modifier. */
function keyPickOf(event: KeyboardEvent, count: number): number | undefined {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return undefined;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return undefined;
  return optionAtKey(event.key, count);
}

/**
 * Number keys pick an option while the card shows and the focus is anywhere in its stage (the product stage, or the
 * constellation's panel with its heading); the card's own keys come first.
 */
function useOptionKeys(
  cardRef: RefObject<HTMLDivElement | null>,
  shown: boolean,
  count: number,
  pick: (index: number) => void
) {
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const card = cardRef.current;
    const root =
      card?.closest<HTMLElement>('.cxp, [data-stage]') ??
      card?.closest<HTMLElement>('[data-live-chat]');
    if (!shown || !root) return;
    const onKey = (event: KeyboardEvent) => {
      const index = keyPickOf(event, count);
      if (index === undefined) return;
      event.preventDefault();
      pickRef.current(index);
    };
    root.addEventListener('keydown', onKey);
    return () => root.removeEventListener('keydown', onKey);
  }, [cardRef, shown, count]);
}

/**
 * Keeps the timeline where the card wants it: a new play starts unanswered; under reduced motion the chat opens
 * on the card; on the picking beat the default answer is the one that plays.
 */
function useCardTimeline(
  context: DockContext,
  chat: LiveChatData,
  onChoose: (branch: string | undefined) => void
) {
  const { plan, state, setState, reduced } = context;
  const askAt = askAtOf(plan.frames[state.chat] ?? []);
  const beat = askBeatOf(plan, state);
  useEffect(() => {
    if (state.phase !== 'typing') return;
    if (state.n === 0) onChoose(undefined);
    if (reduced && askAt >= 0) setState({ chat: state.chat, phase: 'reveal', n: askAt });
  }, [state, reduced, askAt, setState, onChoose]);
  const fallback = defaultBranchOf(chat);
  useEffect(() => {
    if (beat === 'picking') onChoose(fallback);
  }, [beat, fallback, onChoose]);
  return { askAt, beat };
}

/** Whether the state is before the answer frame (the card's two beats and all before them): the open count. */
function useOpenCount(state: DockContext['state'], askAt: number, onOpen: (open: boolean) => void) {
  const before = state.phase === 'typing' || (state.phase === 'reveal' && state.n < askAt + 2);
  const open = askAt >= 0 && before;
  useEffect(() => onOpen(open), [onOpen, open]);
}

/**
 * What the visitor's input does: a pick plays its answer (from the answer on, or its end frame under reduced
 * motion) and plays on; "Something else" on the backup chat starts the scripted order, and its Submit sends it.
 */
function useCardPicks(
  context: DockContext,
  chat: LiveChatData,
  onChoose: (branch: string | undefined) => void,
  { askAt, beat }: { askAt: number; beat: AskFrame['ask'] }
) {
  const { plan, state, setState, play, reduced } = context;
  const order = typesOrder(chat) ? chat.typedOrder : undefined;
  const choose = (branch: string | undefined) => {
    if (!branch) return;
    onChoose(branch);
    const end = pathFramesOf(chat, branch).length - 1;
    setState(pickedStateOf(plan, state.chat, reduced, end));
    play.resume();
  };
  const branches = optionBranchesOf(chat);
  const startOrder = () => {
    if (!order || beat === 'picking') return;
    if (reduced) return choose(order.branch);
    onChoose(order.branch);
    setState({ chat: state.chat, phase: 'reveal', n: askAt + 1 });
    play.resume();
  };
  return {
    pickOption: (index: number) => choose(branches[index]),
    startOrder,
    submitOrder: () => {
      if (order && beat === 'picking') choose(order.branch);
    },
  };
}

/** The option the card shows picked: the recommended one under reduced motion, or once the pointer pressed it. */
function selectedOf(reduced: boolean, act: PickAct, typed: boolean, label: string | undefined) {
  const shown = reduced || (act.picked && !typed);
  return shown && label ? [label] : [];
}

/**
 * The cue on the waiting card: the visitor's turn while it asks; on the picking beat, that the demo itself answers
 * (the pointer's click then never reads as the visitor's own). Decorative words over the card's own labels.
 */
function AskCue({
  beat,
  typed,
  words,
}: {
  beat: AskFrame['ask'];
  typed: boolean;
  words: CardWords | undefined;
}) {
  if (!words) return null;
  const demo = beat === 'picking';
  const text = typed ? words.typing : words.picking;
  return (
    <p className="lv-ask__cue" data-cue={demo ? 'demo' : 'visitor'}>
      {demo ? text : words.yourTurn}
    </p>
  );
}

function QuestionDock({
  context,
  chat,
  onChoose,
  onOpen,
  placeholder,
  words,
  otherTitle,
}: {
  context: DockContext;
  chat: LiveChatData;
  onChoose: (branch: string | undefined) => void;
  onOpen: (open: boolean) => void;
  placeholder: string;
  words: CardWords | undefined;
  otherTitle: string;
}) {
  const { t } = useTranslation('aiChat');
  const { plan, state, view, reduced } = context;
  const cardRef = useRef<HTMLDivElement>(null);
  const timeline = useCardTimeline(context, chat, onChoose);
  const { beat } = timeline;
  const { pickOption, startOrder, submitOrder } = useCardPicks(context, chat, onChoose, timeline);
  useOpenCount(state, timeline.askAt, onOpen);
  // The card as drawn: the asking reply of the frame, its region names filled.
  const question = beat
    ? plan.frames[state.chat]?.[state.n]?.messages.at(-1)?.question?.questions[0]
    : undefined;
  const recommended = recommendedIndexOf(chat);
  const typed = typesOrder(chat);
  const text = chat.typedOrder?.text ?? '';
  const act = usePickAct(beat === 'picking', reduced, typed, text.length);
  useOptionKeys(cardRef, question !== undefined, question?.options.length ?? 0, pickOption);

  return (
    <>
      {question && (
        <div
          ref={cardRef}
          className="lv-ask"
          data-ask={beat}
          onPointerDownCapture={(event) => {
            if ((event.target as HTMLElement).closest('[data-testid="ai-question-other"]'))
              startOrder();
          }}
        >
          <QuestionCardView
            questions={[question]}
            selected={selectedOf(reduced, act, typed, question.options[recommended]?.label)}
            other={typed && beat === 'picking' ? text.slice(0, act.chars) : ''}
            otherDisabled={!typed}
            {...(typed ? {} : { otherTitle })}
            autoFocus={false}
            onPick={(value) => pickOption(question.options.findIndex((o) => o.label === value))}
            onOther={startOrder}
            onSubmit={submitOrder}
          />
          <AskCue beat={beat} typed={typed} words={words} />
          {beat === 'picking' && !reduced && (
            <PickPointer cardRef={cardRef} act={act} option={recommended} />
          )}
        </div>
      )}
      <div className="lv-demo__bar" aria-hidden="true" inert>
        <ChatBarView
          value={view.value}
          placeholder={question ? t('questionReplyDirectly') : placeholder}
          running={view.running}
          disabled={view.unlock !== null}
          variant={question ? 'docked' : 'hero'}
        />
      </div>
    </>
  );
}
