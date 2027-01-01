import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The manifest on disk as the script reads it: its text, or null when the file is missing. Nothing real is read or written. */
const disk = vi.hoisted(() => ({ text: null as string | null, written: [] as string[] }));

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const isManifest = (file: unknown) => String(file).endsWith('video-manifest.json');
  return {
    ...real,
    existsSync: (file: string) => (isManifest(file) ? disk.text !== null : real.existsSync(file)),
    readFileSync: (file: string) => (isManifest(file) ? disk.text : real.readFileSync(file)),
    // No tutorial files, so nothing is hashed.
    statSync: () => {
      throw new Error('ENOENT');
    },
    mkdirSync: () => undefined,
    writeFileSync: (_file: string, text: string) => void disk.written.push(text),
  };
});

const run = () => import('../generate-video-manifest');
const film = { demo: { en: { mp4: { path: 'videos/films/en/demo.mp4', size: 1, sha256: 'x' } } } };

describe('generate-video-manifest: the entries it does not scan', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    disk.written = [];
  });
  afterEach(() => vi.restoreAllMocks());

  it('are carried over', async () => {
    disk.text = JSON.stringify({ tutorials: {}, solutions: { a: {} }, films: film });
    await run();
    expect(JSON.parse(disk.written[0] ?? '')).toMatchObject({ solutions: { a: {} }, films: film });
  });

  it('are empty when there is no manifest yet', async () => {
    disk.text = null;
    await run();
    expect(JSON.parse(disk.written[0] ?? '')).toMatchObject({ solutions: {}, films: {} });
  });

  it.each([
    ['is cut off', '{"solutions": {"a"'],
    ['is empty', ''],
    ['holds no object', 'null'],
    ['has lost its solutions', '{"tutorials": {}}'],
  ])('stop the script, with nothing written, when the manifest %s', async (_name, text) => {
    disk.text = text;
    await expect(run()).rejects.toThrow(/video-manifest\.json exists but cannot be used/);
    expect(disk.written).toEqual([]);
  });
});
