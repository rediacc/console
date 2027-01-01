/** A new config names no language: nobody chose one, so the consent texts of rdc follow the system language. */
import { describe, expect, it } from 'vitest';
import { createEmptyRdcConfig, RdcConfigSchema } from '../schemas.js';

describe('the language of a config', () => {
  it('a new config saves none', () => {
    const config = createEmptyRdcConfig();
    expect(config.defaults).toEqual({ datastoreSize: '95%' });
    expect(RdcConfigSchema.parse(config).defaults?.language).toBeUndefined();
  });

  it.each(['en', 'de', 'klingon'])('control: a saved %s stays as it was typed', (language) => {
    const config = { ...createEmptyRdcConfig(), defaults: { language } };
    expect(RdcConfigSchema.parse(config).defaults?.language).toBe(language);
  });
});
