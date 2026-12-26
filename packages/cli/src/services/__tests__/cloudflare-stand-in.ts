/** A server on this computer that answers like the Cloudflare DNS API. No test calls the real one. */
import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Answer {
  status?: number;
  /** An object is sent as JSON, a text as it is. */
  body: unknown;
}

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
}

const refusal = (code: number, message: string) => ({
  success: false,
  errors: [{ code, message }],
  messages: [],
  result: null,
});

export const REFUSED_TOKEN: Answer = {
  status: 403,
  body: refusal(10000, 'Authentication error'),
};
export const REFUSED_RECORD: Answer = {
  status: 403,
  body: refusal(10001, 'No permission to edit'),
};
export const ok = (result: unknown, more: object = {}): Answer => ({
  body: { success: true, errors: [], messages: [], result, ...more },
});

export class CloudflareStandIn {
  readonly calls: Call[] = [];
  answer: (call: Call) => Answer | 'hang up' = () => ok([]);
  private server: Server | undefined;

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://stand-in');
      const call = {
        method: req.method ?? '',
        path: url.pathname.replace('/client/v4', ''),
        query: url.searchParams,
      };
      this.calls.push(call);
      const answer = this.answer(call);
      if (answer === 'hang up') {
        req.socket.destroy();
        return;
      }
      res.statusCode = answer.status ?? 200;
      res.end(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body));
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server?.close(resolve));
  }

  /** What `node:https` offers as `request`, led to this server. */
  request = (options: object, onAnswer: (res: IncomingMessage) => void) => {
    const { port } = this.server?.address() as AddressInfo;
    return httpRequest({ ...options, hostname: '127.0.0.1', port, agent: false }, onAnswer);
  };
}
