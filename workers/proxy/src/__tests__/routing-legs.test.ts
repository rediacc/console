/** The routing legs the proxy hands the executor (operator report 2026-12-01). */
import { describe, expect, it } from 'vitest';
import { LEG_ROUTING_HEADER, LEG_START_HEADER, withRoutingLegs } from '../routing-legs';

describe('routing legs', () => {
  it('sets the hold since receipt and the pin time, overwriting any value the caller sent', () => {
    const request = new Request('https://proxy.example/v1/command', {
      method: 'POST',
      headers: { [LEG_ROUTING_HEADER]: '999999', authorization: 'Bearer x' },
      body: '{}',
    });
    const legged = withRoutingLegs(request, 1_000, 340, 1_500);
    expect(legged.headers.get(LEG_ROUTING_HEADER)).toBe('500');
    expect(legged.headers.get(LEG_START_HEADER)).toBe('340');
    expect(legged.headers.get('authorization')).toBe('Bearer x');
    expect(legged.method).toBe('POST');
  });

  it('never claims a negative leg', () => {
    const legged = withRoutingLegs(new Request('https://proxy.example/'), 2_000, -5, 1_000);
    expect(legged.headers.get(LEG_ROUTING_HEADER)).toBe('0');
    expect(legged.headers.get(LEG_START_HEADER)).toBe('0');
  });
});
