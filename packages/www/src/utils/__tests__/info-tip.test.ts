import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { placeTip } from '../info-tip';

const icon = { left: 100, right: 116, top: 300, bottom: 316 };
const phone = { width: 390, height: 800 };
const tip = { width: 256, height: 60 };

describe('placeTip', () => {
  it('opens above the icon, centred on it, inside the viewport', () => {
    expect(placeTip({ ...icon, left: 200, right: 216 }, null, tip, phone)).toEqual({
      left: 80,
      top: 232,
    });
    expect(placeTip(icon, null, tip, phone).left).toBe(8);
    expect(placeTip({ ...icon, left: 370, right: 386 }, null, tip, phone).left).toBe(126);
  });

  it('never covers the control it explains where there is room elsewhere', () => {
    const slider = { left: 20, right: 370, top: 320, bottom: 344 };
    expect(placeTip(icon, slider, tip, phone).top + tip.height).toBeLessThanOrEqual(icon.top);
    // No room above: it goes below the slider, not between the icon and the slider.
    const up = (box: typeof icon) => ({ ...box, top: box.top - 280, bottom: box.bottom - 280 });
    expect(placeTip(up(icon), up(slider), tip, phone).top).toBeGreaterThanOrEqual(
      up(slider).bottom
    );
  });

  it('takes the roomier side, still on the screen, when neither has room', () => {
    const low = { width: 390, height: 120 };
    const place = placeTip(
      { ...icon, top: 60, bottom: 76 },
      null,
      { width: 256, height: 100 },
      low
    );
    expect(place.top).toBe(8);
  });
});

describe('InfoTip.astro', () => {
  const markup = readFileSync(new URL('../../components/InfoTip.astro', import.meta.url), 'utf8');

  it('is a button with a name, described by the text it opens', () => {
    expect(markup).toContain(
      '<button type="button" class="info-tip-icon" aria-label={label} aria-describedby={id}>'
    );
    expect(markup).toContain('id={id} role="tooltip"');
  });
});
