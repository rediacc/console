/**
 * Server only: the question card's player (QuestionChat.tsx) imported statically and held
 * (question-chat-lazy.ts holdQuestionChat), so server rendering draws a chat with a card at once and never
 * streams a Suspense fallback. Imported for its effect by the .astro files that render the player
 * (HomeChatStage, SolutionChatStage); never from an island, where it would put the card back in the player's first
 * JavaScript.
 */

import QuestionChat from './QuestionChat';
import { holdQuestionChat } from './question-chat-lazy';

holdQuestionChat(QuestionChat);
