/**
 * The values of a command that stand in a manifest. Each is one plain word or a whole number of its kind.
 */
import { describe, expect, it } from 'vitest';
import { renderCanaryOverlay } from '../repo-release.js';
import { type ReplicaRenderInput, renderReplicaSet } from '../repo-replicate.js';

const canary = {
  repo: 'shop',
  namespace: 'guid-shop',
  service: 'shop',
  image: 'registry.example.com:5000/shop/web:v2',
  port: 8080,
  weight: 10,
  replicas: 1,
};
const replicas: ReplicaRenderInput = {
  repo: 'shop',
  repoGuid: 'guid-shop',
  label: 'g-replicas',
  setName: 'shop-replicas',
  datastore: 'ds-data',
  primaryApp: 'shop',
  image: 'postgres:16',
  port: 5432,
  pvc: 'data',
  headless: false,
  replicas: [{ index: 1, datastoreLabel: 'example.com/ds-1', mountPath: '/mnt/ds/r1' }],
};
const MORE = 'x\ny';

const kinds = (yaml: string): string[] =>
  [...yaml.matchAll(/^kind: (.+)$/gm)].map((match) => match[1]);

describe('the values of a command that stand in a manifest', () => {
  it('holds its own objects', () => {
    expect(kinds(renderCanaryOverlay(canary))).toEqual(['Deployment', 'Service']);
    expect(kinds(renderReplicaSet(replicas))).toEqual([
      'PersistentVolume',
      'StatefulSet',
      'Service',
      'Service',
    ]);
  });

  it.each([
    { image: MORE },
    { image: '' },
    { image: 'web:v2 # x' },
    { service: MORE },
    { port: Number.NaN },
    { replicas: 0.5 },
  ])('a canary refuses %j', (value) => {
    expect(() => renderCanaryOverlay({ ...canary, ...value })).toThrow(/^--\w+ .*not/);
  });

  it.each([
    { image: MORE },
    { primaryApp: MORE },
    { pvc: MORE },
    { pvc: 'a/b' },
    { pvc: 'data/..' },
    { port: 0 },
  ])('a replica set refuses %j', (value) => {
    expect(() => renderReplicaSet({ ...replicas, ...value })).toThrow(/^--[\w-]+ .*not/);
  });

  it.each([`web@sha256:${'a'.repeat(64)}`, 'traefik/whoami:v1.10', 'ghcr.io/a__b/c-d'])(
    'takes the image %s',
    (image) => {
      expect(renderCanaryOverlay({ ...canary, image })).toContain(`image: ${image}\n`);
    }
  );

  it('takes the key of a fork as the name of a Service', () => {
    expect(renderCanaryOverlay({ ...canary, service: 'shop:t1' })).toContain('canary_of: shop:t1');
  });
});
