import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EXTERNAL_LINKS } from '../../config/constants';
import { RoiContactSales } from '../solution-pages/SPRoiCalculator';

describe('ROI calculator contact-sales line', () => {
  it('links to the consultation page the Enterprise card uses', () => {
    const html = renderToStaticMarkup(<RoiContactSales label="Talk to Sales" />);
    expect(html).toContain(`href="${EXTERNAL_LINKS.SCHEDULE_CONSULTATION}"`);
    expect(html).toContain('Talk to Sales');
  });
});

describe('ROI calculator contact-sales line visibility', () => {
  it('renders nothing below the Enterprise threshold', () => {
    expect(renderToStaticMarkup(<RoiContactSales label="Talk to Sales" visible={false} />)).toBe(
      ''
    );
  });
});
