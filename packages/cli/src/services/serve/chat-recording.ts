/** How the chat of the assistant is recorded: the production wiring of the recorder (services/ai/recorder.ts). */

import { AiTranscripts } from '../ai/recorder.js';
import { outputService } from '../core/output.js';
import { type AiChatRecording } from './ai-routes.js';
import { type ServeDeps } from './deps.js';
import { conversationGenerationOf, conversationKeyReader } from './request-keys.js';

/**
 * How the chat route records a turn: sealed under the conversation key the client sealed beside the
 * turn (shared config-crypto scoped-keys.ts), at the CEK generation that key was cut at. A turn
 * that carries none (the daemon's enrolled file) cannot be sealed for the store, and goes
 * unrecorded.
 */
export function chatRecording(recorder: NonNullable<ServeDeps['aiRecorder']>) {
  const recording: AiChatRecording = {
    transcripts: new AiTranscripts(recorder),
    keyOf: ({ principal, request, conversationId, ownerUserId }) => {
      const cekGeneration = conversationGenerationOf(request);
      if (cekGeneration === undefined) {
        return 'the turn carries no conversation key, so its messages cannot be sealed';
      }
      return {
        cekGeneration,
        // Read at sealing time, so the recorder never holds key material.
        key: conversationKeyReader(
          { request },
          {
            orgId: principal.orgId,
            userId: ownerUserId ?? principal.userId,
            conversationId,
            cekGeneration,
          }
        ),
      };
    },
    onUnrecorded: (reason, conversationId) => {
      outputService.warn(`AI conversation ${conversationId} is not recorded: ${reason}`);
    },
  };
  return recording;
}
