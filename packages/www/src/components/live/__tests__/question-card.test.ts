import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import { framesOf, LIVE_READING } from '../live-sequence';
import { pathCuesOf } from '../question-captions';
import {
  ASK_TIMING,
  askAtOf,
  askingIndexOf,
  askingMsOf,
  openCaptionsOf,
  pathChatOf,
  pathFramesOf,
  pickScript,
} from '../question-path';
import { CAPTION_SETS, CVE_SUMMARY_TEXT, captionsOf, QUESTION_TEXT } from '../step-captions';

/**
 * Blind panel QC, fixes 2 to 7: the card reads as the visitor's turn and holds long enough to read, the demo says
 * when it answers itself, the card and the passkey sheet are opaque from their first frame, the tag and the option
 * lines read in dark, the step count has no jump at the answer, and the option lines and summaries speak plainly.
 */
const carded = sampleChats.filter((chat) => chat.trunk && chat.branches);
const css = readFileSync(
  fileURLToPath(new URL('../../../styles/live.css', import.meta.url)),
  'utf8'
);
const en = (key: string, fallback?: string) => fallback ?? key;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** A CSS rule's body by its exact selector line. */
function ruleOf(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
}

/** A keyframes block's body. */
function keyframesOf(name: string): string {
  const at = css.indexOf(`@keyframes ${name} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('\n}', at));
}

describe('the question card waits for the visitor', () => {
  it.each(carded.map((c) => [c.id, c] as const))(
    '%s: holds at least 5 s and the reading time of its question and every option line',
    (_id, chat) => {
      const frames = framesOf(pathChatOf(chat).messages);
      const at = askingIndexOf(frames);
      const question = frames[at]?.messages.at(-1)?.question?.questions[0];
      const text = [
        question?.question ?? '',
        ...(question?.options ?? []).flatMap((o) => [o.label, o.description ?? '']),
      ].join(' ');
      const ms = askingMsOf(frames, at);
      expect(ms).toBeGreaterThanOrEqual(5000);
      expect(ms).toBeGreaterThanOrEqual(
        Math.min(ASK_TIMING.askMax, words(text) * LIVE_READING.perWord)
      );
      const asking = pathFramesOf(chat).find((f) => f.ask === 'asking');
      expect(asking?.ms).toBe(ms);
    }
  );

  it('says the demo answers before the pointer moves, and clicks only after a glide', () => {
    for (const typed of [false, true]) {
      const [first, second] = pickScript(typed, 20);
      // The cue switches on the beat's start; the pointer leaves its corner later and presses after its glide.
      expect(first?.at).toBeGreaterThanOrEqual(500);
      expect((second?.at ?? 0) - (first?.at ?? 0)).toBeGreaterThanOrEqual(700);
    }
  });

  it('gives the card its cue words in the card chats caption sets only', () => {
    expect(captionsOf(en, 'ai').card?.yourTurn).toBe('Your turn: pick an answer');
    expect(captionsOf(en, 'question').card?.picking).toBe('Picking the recommended answer');
    expect(captionsOf(en, 'hero').card).toBeUndefined();
    expect(Object.keys(QUESTION_TEXT)).toEqual([
      'otherDemo',
      'yourTurn',
      'picking',
      'typing',
      'stepOpen',
    ]);
  });

  it('enters at full contrast: the card and the passkey sheet never fade in', () => {
    for (const selector of ['.lv-ask', '.lv-moment__scrim', '.lv-moment__sheet']) {
      const name = /animation:\s*([\w-]+)/.exec(ruleOf(selector))?.[1] ?? '';
      expect(name, selector).not.toBe('');
      expect(keyframesOf(name), `${selector} ${name}`).not.toMatch(/opacity/);
    }
    expect(ruleOf('.lv-moment__sheet')).toMatch(/background: var\(--card\)/);
  });
});

/** The sRGB relative luminance of an oklch colour (CSS Color 4). */
function luminance([l, c, h]: readonly number[]): number {
  const a = (c ?? 0) * Math.cos(((h ?? 0) * Math.PI) / 180);
  const b = (c ?? 0) * Math.sin(((h ?? 0) * Math.PI) / 180);
  const L = l ?? 0;
  const lms = [
    (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (L - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ] as const;
  const rgb = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ].map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * (rgb[0] ?? 0) + 0.7152 * (rgb[1] ?? 0) + 0.0722 * (rgb[2] ?? 0);
}

const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const contrast = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
/** A grey-ish approximation of a translucent tint over a ground: blend the luminances' encoded values. */
const over = (tint: number, ground: number, alpha: number) => {
  const e = encode(tint) * alpha + encode(ground) * (1 - alpha);
  return e <= 0.04045 ? e / 12.92 : ((e + 0.055) / 1.055) ** 2.4;
};
const mix = (x: readonly number[], y: readonly number[], share: number) =>
  x.map((v, i) => v * share + (y[i] ?? 0) * (1 - share));

const tokensPath = fileURLToPath(
  new URL('../../../../../../private/account/ui/src/tokens.generated.css', import.meta.url)
);

/** The oklch tokens of a theme block of the shared package's generated tokens, read by name. */
function tokensOf(block: 'light' | 'dark'): (name: string) => number[] {
  const text = readFileSync(tokensPath, 'utf8');
  const marker = block === 'dark' ? "[data-theme='dark'] .rdui {" : '.rdui {';
  const start = text.indexOf(marker);
  const body = text.slice(start, text.indexOf('\n}', start));
  const out = new Map<string, number[]>();
  for (const m of body.matchAll(/--([\w-]+):\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/g))
    out.set(m[1] as string, [Number(m[2]), Number(m[3]), Number(m[4])]);
  return (name) => {
    const value = out.get(name);
    if (!value) throw new Error(`no token --${name}`);
    return value;
  };
}

describe.skipIf(!existsSync(tokensPath))('the card reads in both themes', () => {
  const share =
    Number(
      /var\(--primary\) (\d+)%, var\(--foreground\)/.exec(
        ruleOf(".lv-ask [class~='text-primary']")
      )?.[1]
    ) / 100;

  it.each(['light', 'dark'] as const)(
    '%s: the "Recommended" tag and the option lines reach 4.5:1',
    (theme) => {
      const t = tokensOf(theme);
      const bg = luminance(t('background'));
      const tag = luminance(mix(t('primary'), t('foreground'), share));
      const tint = over(luminance(t('primary')), bg, 0.1);
      expect(share).toBeGreaterThan(0);
      expect(contrast(tag, tint)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(luminance(t('muted-foreground')), bg)).toBeGreaterThanOrEqual(4.5);
    }
  );
});

describe('the step count before and after the answer', () => {
  const captions = captionsOf(en, 'ai');

  it.each(carded.map((c) => [c.id, c] as const))(
    '%s: the steps so far and no total until the answer, then the whole path; no step renumbers',
    (_id, chat) => {
      for (const [branch, path] of Object.entries(pathCuesOf(chat) ?? {})) {
        const askAt = askAtOf(pathFramesOf(chat, branch));
        const own = { ...captionsOf(en, chat.id === 'fix-a-cve' ? 'ai' : 'question') };
        const items = path.items.map((i) => own.items[i] ?? '');
        const open = openCaptionsOf({ ...own, items }, path.cues, askAt);
        const trunk = path.cues.filter((c) => c <= askAt).length;
        expect(open.items, branch).toEqual(items.slice(0, trunk));
        expect(open.progress).toBe('Step {{current}}');
        // Every answer shares the steps before the card, so the open count is the same on every path.
        expect(trunk).toBe(chat.id === 'move-a-repo' ? 1 : 2);
      }
    }
  );

  it('leaves a caption set without the card words untouched', () => {
    const hero = captionsOf(en, 'hero');
    expect(openCaptionsOf(hero, [1, 2], 1)).toBe(hero);
    expect(openCaptionsOf(captions, undefined, 1)).toBe(captions);
  });
});

/** A branch's Result line and the AI's words in it. */
const aiWordsOf = (b: { result: string; messages: { role: string; text: string }[] }) => [
  b.result,
  ...b.messages.filter((m) => m.role === 'assistant').map((m) => m.text),
];

describe('plain words on the cards and in the summaries', () => {
  const texts = (chat: (typeof carded)[number]) => {
    const q = chat.trunk?.at(-1)?.question?.questions[0];
    return (q?.options ?? []).flatMap((o) => [o.label, o.description ?? '']);
  };

  it('says "restore point" with an example, never "Snapshot first"', () => {
    const move = carded.find((c) => c.id === 'move-a-repo');
    const [label, line] = move ? texts(move) : [];
    expect(label).toBe('Keep a restore point first, then move');
    expect(line).toMatch(/for example/);
    for (const chat of carded) expect(texts(chat).join(' ')).not.toMatch(/snapshot first/i);
  });

  it('names the fixed version, not the image, and "fixed copy" only on the approved CVE card', () => {
    const summaries = Object.values(CVE_SUMMARY_TEXT).map(([, text]) => text);
    const captions = [...Object.values(CAPTION_SETS.ai), ...Object.values(CAPTION_SETS.question)];
    // The AI's words and each answer's Result line; the person's answer repeats the approved option title.
    const replies = carded.flatMap((c) => Object.values(c.branches ?? {}).flatMap(aiWordsOf));
    for (const text of [...summaries, ...captions, ...replies]) {
      expect(text).not.toMatch(/image v2\.4|v2\.4 →|fixed image/);
      expect(text).not.toMatch(/fixed copy/i);
    }
    expect(summaries).toContain('Fixed: billing-api runs the fixed version (v2.4.1)');
  });
});
