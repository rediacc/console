import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { type KeyAction, keyAction, matchOptions, type Option } from './options';

/** From here on a list is long enough to type in it; below, a phone keyboard would only cover it. */
const SEARCH_FROM = 16;

interface PlaceFieldProps {
  name: 'location' | 'language' | 'currency';
  label: string;
  /** Built on the first opening: the names of all countries are work that most visits never need. */
  options: () => readonly Option[];
  count: number;
  value: string | null;
  /** The words for `value`; null shows the placeholder. */
  shown: string | null;
  shownLang?: string;
  placeholder: string;
  noMatch: string;
  note?: string;
  onChoose: (value: string) => void;
}

/** Keeps the active option in sight without moving the page; the chosen one stands in the middle of a list that opens. */
function showOption(list: HTMLElement | null, index: number, opening: boolean): void {
  const option = list?.children[index] as HTMLElement | undefined;
  if (!list || !option) return;
  if (opening) {
    list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
    return;
  }
  const top = option.offsetTop;
  const bottom = top + option.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

/** The least height that is worth a list: about four options. */
const LIST_MIN = 180;

/**
 * Gives the list the side with room for it, and no more height than is free there. The keyboard of a phone and the bar at
 * the top cover the page, so only the part in sight counts. In the drawer the list stands in the flow under its field,
 * which goes to the top: the best matches come first and must be seen.
 */
function placeList(field: HTMLElement, popup: HTMLElement): void {
  const drawer = field.closest<HTMLElement>('.nav-drawer-body');
  if (drawer) field.scrollIntoView({ block: 'start' });
  const seen = window.visualViewport;
  const seenTop = seen?.offsetTop ?? 0;
  const seenBottom = seenTop + (seen?.height ?? window.innerHeight);
  const covered = drawer
    ? drawer.getBoundingClientRect().top
    : (document.getElementById('navigation')?.getBoundingClientRect().bottom ?? 0);
  const end = drawer?.getBoundingClientRect().bottom ?? seenBottom;
  const input = field.querySelector('input')?.getBoundingClientRect();
  if (!input) return;
  const below = Math.min(seenBottom, end) - input.bottom;
  const above = input.top - Math.max(seenTop, covered);
  const up = !drawer && below < LIST_MIN && above > below;
  popup.dataset.side = up ? 'up' : 'down';
  popup.style.setProperty('--place-room', `${Math.max((up ? above : below) - 16, 96)}px`);
}

const startsSearch = ({ key, ctrlKey, metaKey, altKey }: React.KeyboardEvent) =>
  (key.length === 1 || key === 'Backspace') && !ctrlKey && !metaKey && !altKey;

const ListOption: React.FC<{
  id: string;
  option: Option;
  chosen: boolean;
  active: boolean;
  onChoose: () => void;
}> = ({ id, option, chosen, active, onChoose }) => (
  <div
    id={id}
    className="place-option"
    role="option"
    aria-selected={chosen}
    data-active={active || undefined}
    onClick={onChoose}
  >
    <span className="place-option-label" lang={option.lang}>
      {option.label}
    </span>
    {option.note && <span className="place-option-note">{option.note}</span>}
    {chosen && (
      <svg
        className="place-check"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
    )}
  </div>
);

interface ListPopupProps {
  /** The one of the field, which the names of its parts begin with. */
  id: string;
  popupRef: React.RefObject<HTMLDivElement | null>;
  listRef: React.RefObject<HTMLDivElement | null>;
  open: boolean;
  found: readonly Option[];
  value: string | null;
  active: number;
  noMatch: string;
  onChoose: (option: Option) => void;
}

const ListPopup: React.FC<ListPopupProps> = ({
  id,
  popupRef,
  listRef,
  open,
  found,
  value,
  active,
  noMatch,
  onChoose,
}) => (
  <div className="place-popup" hidden={!open} ref={popupRef}>
    <div
      ref={listRef}
      id={`${id}-list`}
      className="place-list"
      role="listbox"
      aria-labelledby={`${id}-label`}
      // The field keeps the focus, so the list closes only when the visitor leaves it.
      onMouseDown={(event) => event.preventDefault()}
    >
      {found.map((option, index) => (
        <ListOption
          key={option.value}
          id={`${id}-${option.value}`}
          option={option}
          chosen={option.value === value}
          active={index === active}
          onChoose={() => onChoose(option)}
        />
      ))}
    </div>
    <p className="place-none" role="status">
      {open && found.length === 0 ? noMatch : ''}
    </p>
  </div>
);

/** A select with a search in it: a combobox by the ARIA practices, so that the focus never leaves the field. */
const PlaceField: React.FC<PlaceFieldProps> = ({
  name,
  label,
  options,
  count,
  value,
  shown,
  shownLang,
  placeholder,
  noMatch,
  note,
  onChoose,
}) => {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<readonly Option[] | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const open = list !== null;
  const found = list ? matchOptions(list, search ?? '') : [];

  const openList = (typed: string | null = null) => {
    const all = options();
    setList(all);
    setSearch(typed);
    const chosen = all.findIndex((option) => option.value === value);
    setActive(typed === null ? Math.max(chosen, 0) : 0);
    // The name stands selected, so that typing replaces it.
    if (typed === null) inputRef.current?.select();
  };
  const close = () => {
    setList(null);
    setSearch(null);
  };
  const choose = (option: Option | undefined) => {
    close();
    // Also the same one again: a location that was only guessed is a choice from then on.
    if (option) onChoose(option.value);
  };

  const fieldRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (fieldRef.current && popupRef.current) placeList(fieldRef.current, popupRef.current);
    };
    place();
    // The keyboard of a phone comes after the list.
    window.visualViewport?.addEventListener('resize', place);
    return () => window.visualViewport?.removeEventListener('resize', place);
  }, [open]);

  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open) showOption(listRef.current, active, !wasOpen.current);
    wasOpen.current = open;
  }, [open, active]);

  // React sets the text of a closed field after the selection of the opening; a selection left behind looks like a mark.
  useEffect(() => {
    const input = inputRef.current;
    // Safari would move the focus here from wherever it is.
    if (!open && input === document.activeElement) input?.setSelectionRange(0, 0);
  }, [open]);

  const perform = (action: KeyAction) => {
    switch (action.do) {
      case 'open':
        return openList();
      case 'move':
        return setActive(action.to);
      case 'choose':
        return choose(found[active]);
      default:
        return close();
    }
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const action = event.nativeEvent.isComposing
      ? null
      : keyAction(event.key, { open, active, count: found.length });
    if (!action) {
      // A closed field shows the chosen name: the first letter of a search replaces it.
      if (!open && startsSearch(event)) inputRef.current?.select();
      return;
    }
    // Escape closes one thing at a time: the list, then the panel, then the drawer of the header.
    if (action.do !== 'leave') {
      event.preventDefault();
      event.stopPropagation();
    }
    perform(action);
  };
  const activeId = open && found[active] ? `${id}-${found[active].value}` : undefined;

  return (
    <div className="place-field" data-field={name} ref={fieldRef}>
      <label htmlFor={`${id}-input`} className="place-label" id={`${id}-label`}>
        {label}
      </label>
      <div className="place-control" data-open={open || undefined}>
        <input
          ref={inputRef}
          id={`${id}-input`}
          className="place-input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-describedby={note ? `${id}-note` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode={count < SEARCH_FROM ? 'none' : 'search'}
          enterKeyHint="done"
          lang={search === null ? shownLang : undefined}
          placeholder={placeholder}
          value={search ?? shown ?? ''}
          onChange={(event) => openList(event.target.value)}
          onClick={() => {
            if (!open) openList();
          }}
          onKeyDown={onKeyDown}
          onBlur={close}
        />
        <svg
          className="place-chevron"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
        <ListPopup
          id={id}
          popupRef={popupRef}
          listRef={listRef}
          open={open}
          found={found}
          value={value}
          active={active}
          noMatch={noMatch}
          onChoose={choose}
        />
      </div>
      {note && (
        <p className="place-note" id={`${id}-note`}>
          {note}
        </p>
      )}
    </div>
  );
};

export default PlaceField;
