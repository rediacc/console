/**
 * A name that somebody else chose, such as the one an AI program gives itself, where a person decides by it: on one line,
 * and without the characters that turn the direction of the text around it.
 */
export const isPlainLabel = (label: string): boolean =>
  !/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(label);
