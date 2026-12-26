import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  chooseEncoder,
  ENCODER_CONTRACT_PATH,
  type EncoderProbes,
  encoderEnv,
  encoderPlan,
  gpuLockFile,
  loadEncoderContract,
  qsvDevice,
  requestedEncoder,
  takeGpuLease,
  type VideoEncoderName,
} from '../video-encoder.ts';

const contract = loadEncoderContract();

function probes(opts: {
  works?: VideoEncoderName[];
  lease?: boolean;
}): EncoderProbes & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    works: (name) => {
      calls.push(`works:${name}`);
      return (opts.works ?? []).includes(name);
    },
    takeGpuLease: () => {
      calls.push('lease');
      return opts.lease
        ? { held: true, release: () => calls.push('release') }
        : { held: false, why: 'held by pid=1 label=tts' };
    },
  };
}

describe('requestedEncoder', () => {
  const quiet = (): void => {};

  it('defaults to the contract default and accepts every name, case-insensitively', () => {
    expect(requestedEncoder(contract, {}, quiet)).toBe('nvenc');
    expect(requestedEncoder(contract, { MEDIA_VIDEO_ENCODER: 'QSV' }, quiet)).toBe('qsv');
    expect(requestedEncoder(contract, { MEDIA_VIDEO_ENCODER: ' cpu ' }, quiet)).toBe('cpu');
  });

  it('refuses an unknown value instead of guessing', () => {
    expect(() => requestedEncoder(contract, { MEDIA_VIDEO_ENCODER: 'vaapi' }, quiet)).toThrow(
      /MEDIA_VIDEO_ENCODER=vaapi; expected one of nvenc, qsv, cpu/
    );
  });

  it('maps the deprecated RDC_TUTORIAL_HWENC alias and says it is deprecated', () => {
    const lines: string[] = [];
    const warn = (l: string): void => {
      lines.push(l);
    };
    expect(requestedEncoder(contract, { RDC_TUTORIAL_HWENC: '1' }, warn)).toBe('nvenc');
    expect(requestedEncoder(contract, { RDC_TUTORIAL_HWENC: '0' }, warn)).toBe('cpu');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/RDC_TUTORIAL_HWENC is deprecated/);
  });

  it('lets MEDIA_VIDEO_ENCODER win over the alias, still warning', () => {
    const lines: string[] = [];
    const env = { RDC_TUTORIAL_HWENC: '0', MEDIA_VIDEO_ENCODER: 'qsv' };
    expect(requestedEncoder(contract, env, (l) => lines.push(l))).toBe('qsv');
    expect(lines).toHaveLength(1);
  });
});

describe('chooseEncoder', () => {
  it('uses nvenc when the lease is free and the encoder works, keeping the lease', () => {
    const p = probes({ lease: true, works: ['nvenc', 'qsv'] });
    const choice = chooseEncoder(contract, 'nvenc', p);
    expect(choice.encoder).toBe('nvenc');
    expect(p.calls).toEqual(['lease', 'works:nvenc']);
    choice.release();
    expect(p.calls.at(-1)).toBe('release');
  });

  it('falls to qsv when the GPU lease is busy, without probing nvenc', () => {
    const p = probes({ lease: false, works: ['nvenc', 'qsv'] });
    const choice = chooseEncoder(contract, 'nvenc', p);
    expect(choice.encoder).toBe('qsv');
    expect(p.calls).toEqual(['lease', 'works:qsv']);
    expect(choice.skipped[0]).toMatch(/GPU lease busy.*label=tts/);
  });

  it('releases the lease when nvenc fails its probe, then tries qsv', () => {
    const p = probes({ lease: true, works: ['qsv'] });
    expect(chooseEncoder(contract, 'nvenc', p).encoder).toBe('qsv');
    expect(p.calls).toEqual(['lease', 'works:nvenc', 'release', 'works:qsv']);
  });

  it('ends at cpu when neither hardware encoder is usable', () => {
    const p = probes({ lease: false, works: [] });
    const choice = chooseEncoder(contract, 'nvenc', p);
    expect(choice.encoder).toBe('cpu');
    expect(choice.skipped).toHaveLength(2);
  });

  it('never takes the GPU lease for qsv or cpu', () => {
    const q = probes({ lease: true, works: ['qsv'] });
    expect(chooseEncoder(contract, 'qsv', q).encoder).toBe('qsv');
    expect(q.calls).toEqual(['works:qsv']);
    const c = probes({ lease: true, works: ['nvenc', 'qsv'] });
    expect(chooseEncoder(contract, 'cpu', c).encoder).toBe('cpu');
    expect(c.calls).toEqual([]);
  });
});

describe('qsvDevice', () => {
  const spec = contract.encoders.qsv;
  const fs = (present: string[], drivers: Record<string, string>) => ({
    exists: (p: string) => present.includes(p),
    renderNodes: () => Object.keys(drivers),
    driverOf: (n: string) => drivers[n] ?? null,
  });

  it('takes the env override first, then the contract default when it exists', () => {
    expect(qsvDevice(spec, { MEDIA_QSV_DEVICE: '/dev/dri/renderD130' }, fs([], {}))).toBe(
      '/dev/dri/renderD130'
    );
    expect(qsvDevice(spec, {}, fs(['/dev/dri/renderD129'], {}))).toBe('/dev/dri/renderD129');
  });

  it('discovers the Intel render node when the default is absent', () => {
    const drivers = { renderD128: 'i915', renderD129: 'nvidia' };
    expect(qsvDevice(spec, {}, fs([], drivers))).toBe('/dev/dri/renderD128');
    expect(qsvDevice(spec, {}, fs([], { renderD128: 'nvidia' }))).toBe('/dev/dri/renderD129');
  });
});

describe('encoder.json parity', () => {
  it('the TypeScript reader emits exactly the contract numbers', () => {
    const raw = JSON.parse(readFileSync(ENCODER_CONTRACT_PATH, 'utf8'));
    expect(raw.env).toBe('MEDIA_VIDEO_ENCODER');
    expect(raw.default).toBe('nvenc');
    expect(encoderPlan(contract, 'nvenc', '/dev/null').codecArgs).toEqual([
      '-c:v',
      'h264_nvenc',
      '-preset',
      'p5',
      '-tune',
      'hq',
      '-rc',
      'vbr',
      '-cq',
      '25',
      '-b:v',
      '0',
      '-pix_fmt',
      'yuv420p',
    ]);
    const qsv = encoderPlan(contract, 'qsv', '/dev/dri/renderD129');
    expect(qsv.codecArgs).toEqual([
      '-c:v',
      'h264_qsv',
      '-preset',
      'medium',
      '-global_quality',
      '20',
      '-pix_fmt',
      'nv12',
    ]);
    expect(qsv.globalArgs).toEqual([
      '-init_hw_device',
      'vaapi=va:/dev/dri/renderD129',
      '-init_hw_device',
      'qsv=qs@va',
    ]);
    expect(encoderPlan(contract, 'cpu', '').codecArgs).toEqual([
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
    ]);
    for (const name of ['nvenc', 'qsv', 'cpu'] as const) {
      const spec = raw.encoders[name];
      expect(encoderPlan(contract, name, 'x').codecArgs).toEqual([
        '-c:v',
        spec.codec,
        ...spec.args,
        '-pix_fmt',
        spec.pixFmt,
      ]);
      expect(raw.fallback[name].at(-1)).toBe('cpu');
    }
  });

  it('reads exactly the variables the contract names', () => {
    const named = new Set([
      contract.env,
      contract.gpuLock.env,
      contract.encoders.qsv.device?.env,
      ...Object.keys(contract.deprecatedAliases),
    ]);
    expect(new Set(Object.keys(encoderEnv()))).toEqual(named);
  });

  it('uses the lock path generative gpu_lock.py defaults to, overridable the same way', () => {
    expect(gpuLockFile(contract, {})).toBe('/var/tmp/rediacc-gpu/rediacc-gpu.lock');
    expect(gpuLockFile(contract, { MEDIA_GPU_LOCK_FILE: '/tmp/x.lock' })).toBe('/tmp/x.lock');
  });
});

describe('takeGpuLease (real flock)', () => {
  const outsideTry = (file: string): number | null =>
    spawnSync('flock', ['-n', '-E', '75', file, 'true']).status;

  it('holds the lock with an identity line, excludes others, and releases', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gpulease-'));
    const file = path.join(dir, 'gpu.lock');
    try {
      const lease = takeGpuLease(file, 'test-render');
      expect(lease.held).toBe(true);
      expect(readFileSync(file, 'utf8')).toMatch(
        new RegExp(`^pid=${process.pid} host=\\S+ label=test-render#[0-9a-f]{8} since=\\S+Z argv=`)
      );
      // CONTROL: a lease that does not exclude would pass the rest of this test.
      expect(outsideTry(file)).toBe(75);
      if (lease.held) lease.release();
      let status = outsideTry(file);
      for (let i = 0; i < 50 && status !== 0; i++) {
        spawnSync('sleep', ['0.05']);
        status = outsideTry(file);
      }
      expect(status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports busy with the holder when another process has the lock', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'gpulease-'));
    const file = path.join(dir, 'gpu.lock');
    const holder = spawn(
      'flock',
      [file, 'sh', '-c', 'echo "pid=1 label=tts" > "$0"; echo held; cat >/dev/null', file],
      { stdio: ['pipe', 'pipe', 'ignore'] }
    );
    try {
      await new Promise((r) => holder.stdout?.once('data', r));
      const lease = takeGpuLease(file, 'test-render');
      expect(lease.held).toBe(false);
      if (!lease.held) expect(lease.why).toContain('label=tts');
    } finally {
      holder.stdin?.end();
      holder.kill();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
