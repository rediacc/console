/**
 * The body of an OpenAI-compatible request with no `content: null`. The SDK writes null for an assistant
 * message that only called a tool, which the OpenAI format allows and Cloudflare's endpoint answers with
 * HTTP 400, so every turn failed on its second step. An empty text says the same everywhere.
 */
export function withoutNullContent(body: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(body.messages)) return body;
  const messages = body.messages.map((message: Record<string, unknown>) =>
    message.content === null ? { ...message, content: '' } : message
  );
  return { ...body, messages };
}
