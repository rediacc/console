import { describe, expect, it } from 'vitest';
import { main, parseExports } from '../../scripts/mobile.js';

describe('npm run mobile', () => {
  it('reads the toolchain exports and expands $PATH', () => {
    const env = parseExports('export JAVA_HOME="/t/jdk"\nexport PATH="/t/jdk/bin:$PATH"\nnoise\n', {
      PATH: '/usr/bin',
    });
    expect(env.JAVA_HOME).toBe('/t/jdk');
    expect(env.PATH).toBe('/t/jdk/bin:/usr/bin');
  });
  it('refuses a signed build and unknown actions', async () => {
    expect(await main(['android', 'bundle'])).toBe(1);
    expect(await main(['android', 'nope'])).toBe(1);
    expect(await main([])).toBe(1);
  });
});
