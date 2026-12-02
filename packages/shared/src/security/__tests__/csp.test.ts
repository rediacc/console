import { describe, expect, it } from 'vitest';
import { admitsStaticSvg } from '../csp.js';

describe('admitsStaticSvg href rule', () => {
  const svg = (attrs: string) => `<svg viewBox="0 0 1 1"><path ${attrs}/></svg>`;

  it('admits fragment references, quoted with either quote or bare (control)', () => {
    expect(admitsStaticSvg(svg('fill="url(#a)"'))).toBe(true);
    expect(admitsStaticSvg(svg('href="#a"'))).toBe(true);
    expect(admitsStaticSvg(svg("href='#a'"))).toBe(true);
    expect(admitsStaticSvg(svg('href=#a'))).toBe(true);
    expect(admitsStaticSvg(svg('xlink:href="#a"'))).toBe(true);
  });

  it('refuses every non-fragment reference, quoted or bare', () => {
    expect(admitsStaticSvg(svg('href="https://example.test/x"'))).toBe(false);
    expect(admitsStaticSvg(svg("href='/x.svg#a'"))).toBe(false);
    expect(admitsStaticSvg(svg('href=https://example.test/x'))).toBe(false);
    expect(admitsStaticSvg(svg('xlink:href = "data:image/png;base64,AA"'))).toBe(false);
    expect(admitsStaticSvg(svg('href=""'))).toBe(false);
  });
});
