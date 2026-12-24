import { describe, expect, it } from 'vitest';
import { assertNodeFloor, leftToPqNode, MIN_NODE, NODE_RUNNER } from './kat-fixtures.js';

describe('the Node floor of the PQ known-answer runner', () => {
  it('leaves the runner to test:pq-node below the floor and keeps it at or above', () => {
    expect(leftToPqNode('24.14.0')).toEqual([NODE_RUNNER]);
    expect(leftToPqNode('26.9.1')).toEqual([NODE_RUNNER]);
    expect(leftToPqNode(MIN_NODE)).toEqual([]);
    expect(leftToPqNode('27.0.0')).toEqual([]);
  });

  it('refuses an older Node by name and accepts the floor', () => {
    expect(() => assertNodeFloor('24.14.0')).toThrow(/this is Node 24\.14\.0/);
    expect(() => assertNodeFloor(MIN_NODE)).not.toThrow();
  });
});
