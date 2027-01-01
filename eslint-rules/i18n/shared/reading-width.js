/** Letters that take the room of two: Chinese, Japanese and Korean. A dozen of them say as much as a line of Latin letters. */
const WIDE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/gu;

/** The room a text takes in a search result, in Latin letters. */
export const readingWidth = (text) => text.length + (text.match(WIDE)?.length ?? 0);
