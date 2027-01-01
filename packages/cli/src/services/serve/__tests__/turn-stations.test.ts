/** A chat turn ends with the times it passed its stations, the steps before the route included. */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { requestTimingOf } from '../request-timing.js';
import { noteArrival, rebindArrival, TurnStations } from '../turn-stations.js';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('the stations of a turn', () => {
  it('count from the receipt of the account server, with what came before the route', async () => {
    const app = new Hono();
    app.use('*', noteArrival);
    app.use('*', async (c, next) => {
      // A sealed request is opened here, which takes its time and leaves another request behind.
      await wait(40);
      const opened = new Request(c.req.raw);
      rebindArrival(c.req.raw, opened);
      c.req.raw = opened;
      await next();
    });
    app.post('/chat', async (c) => {
      const stations = new TurnStations(c.req.raw, requestTimingOf(c.req.raw.headers));
      await wait(20);
      stations.pass('call_sent');
      return c.json(stations.line());
    });
    const legs = { 'x-rediacc-leg-account-ms': '300', 'x-rediacc-leg-routing-ms': '200' };
    const answer = await app.request('/chat', { method: 'POST', headers: legs });
    const { kind, stations } = (await answer.json()) as ReturnType<TurnStations['line']>;
    expect(kind).toBe('stations');
    const at = Object.fromEntries(stations);
    expect(stations.map(([name]) => name)).toEqual(['received', 'opened', 'call_sent']);
    expect(at.received).toBe(500);
    expect(at.opened).toBeGreaterThanOrEqual(535);
    expect(at.call_sent).toBeGreaterThanOrEqual((at.opened ?? 0) + 15);
  });

  it('tell when an executor that was asleep began to start, and say nothing of one that was awake', () => {
    const passed = (legs: Record<string, string>) => {
      const timing = requestTimingOf(new Headers(legs), 10_000);
      return new TurnStations(new Request('http://x'), timing).line().stations;
    };
    const legs = { 'x-rediacc-leg-account-ms': '300', 'x-rediacc-leg-routing-ms': '900' };
    expect(passed({ ...legs, 'x-rediacc-leg-start-ms': '700' }).slice(0, 2)).toEqual([
      ['wake', 500],
      ['received', 1200],
    ]);
    expect(passed(legs)[0]).toEqual(['received', 1200]);
  });

  it('say how busy the process was while it waited for the first model call, and only for that', async () => {
    const stations = new TurnStations(new Request('http://x'), { originMs: 0, receivedAtMs: 0 });
    stations.pass('call_sent');
    expect(stations.line().first_call).toBeUndefined();
    await wait(30);
    const until = Date.now() + 120;
    while (Date.now() < until);
    await wait(30);
    stations.pass('call_answered');
    const first = stations.line().first_call;
    expect(first?.blocked_ms).toBeGreaterThanOrEqual(90);
    expect(first?.cpu_ms).toBeGreaterThan(0);
    stations.pass('call_sent');
    stations.pass('call_answered');
    expect(stations.line().first_call).toEqual(first);
  });
});
