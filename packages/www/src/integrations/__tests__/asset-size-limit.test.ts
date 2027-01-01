import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import assetSizeLimitIntegration, { MAX_ASSET_BYTES, oversizedAssets } from '../asset-size-limit';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-size-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A file of that size that takes no space on the disk. */
function plant(name: string, size: number): void {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
  fs.truncateSync(file, size);
}

const done = () => {
  const hook = assetSizeLimitIntegration().hooks['astro:build:done'];
  return (hook as unknown as (args: { dir: URL }) => void)({ dir: pathToFileURL(`${dir}/`) });
};

describe('asset-size-limit', () => {
  it('fails the build and names each file that is too large, the largest first', () => {
    plant('sitemap-0.xml', MAX_ASSET_BYTES + 1);
    plant('assets/video/a.mp4', MAX_ASSET_BYTES * 2);
    plant('index.html', 10);
    expect(oversizedAssets(dir)).toEqual([
      'assets/video/a.mp4 (50.0 MiB)',
      'sitemap-0.xml (25.0 MiB)',
    ]);
    expect(done).toThrow(/at most 25 MiB.*a\.mp4.*sitemap-0\.xml/);
  });

  it('CONTROL: lets a file of exactly the limit pass', () => {
    plant('sitemap-0.xml', MAX_ASSET_BYTES);
    expect(done).not.toThrow();
  });
});
