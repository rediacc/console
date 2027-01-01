/**
 * What a player around one chat (HomeChatPlayer.tsx) hands the chat in place of its own: autoplay, visibility,
 * the chat count, where to start, and where it hands back (its loop's end, a step past either end, the machine
 * pair it drew for the recents' titles).
 */
import type { ChatShare } from './scene-progress';
import type { Autoplay } from './use-autoplay';

export interface ChatHost {
  play: Autoplay;
  onScreen: boolean;
  /** Leads the caption line, for example "Chat 2 of 4". */
  prefix: string;
  /** Start at the first caption, or at the finished chat (a step back from the next chat). */
  entry: 'start' | 'end';
  /** The player's first play: what a visitor sees first. */
  opening: boolean;
  /** The chat would loop: the player moves on. */
  onEnd: () => void;
  /** A step went past the first (-1) or the last (1) caption. */
  onEdge: (direction: -1 | 1) => void;
  /** The drawn machine pair's names, for the recents' titles. */
  onFill: (values: Readonly<Record<string, string>>) => void;
  /** How far the chat has played (scene-progress.ts chatShareOf), for the home hero's job chips. */
  onProgress?: (share: ChatShare) => void;
}
