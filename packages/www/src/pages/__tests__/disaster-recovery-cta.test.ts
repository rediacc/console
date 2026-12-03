import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// .astro files cannot be imported under this vitest config, so the final CTA row is cut out of the source and its elements are checked one by one.
const page = readFileSync(
  fileURLToPath(new URL('../[lang]/disaster-recovery.astro', import.meta.url)),
  'utf8'
);

const actions = (source: string): string => {
  const section = source.indexOf('id="get-started"');
  expect(section, 'the final CTA section exists').toBeGreaterThan(-1);
  const row = source.indexOf('<div class="cta-actions">', section);
  expect(row, 'the CTA action row exists').toBeGreaterThan(-1);
  return source.slice(row, source.indexOf('</section>', row));
};
const accountLink = (source: string): string | undefined =>
  /<AccountLink\b[\s\S]*?\/>/.exec(source)?.[0];

describe('disaster-recovery final CTA', () => {
  const cta = actions(page);

  it('opens the account page with its tracking through AccountLink', () => {
    const link = accountLink(cta);
    expect(link).toBeDefined();
    expect(link).toContain('className="btn btn-primary btn-large"');
    expect(link).toContain('trackEvent="cta_click"');
    expect(link).toContain('trackLabel="disaster-recovery-final-cta-account"');
    expect(link).toContain('trackDest="account"');
    expect(link).toContain('finalCta.buttons.startFree');
    expect(link).not.toContain('SCHEDULE_CONSULTATION');
  });

  it('keeps the scheduler as the secondary button after the account link', () => {
    expect(cta.indexOf('<AccountLink')).toBeLessThan(cta.indexOf('SCHEDULE_CONSULTATION'));
    expect(cta).toMatch(/href=\{EXTERNAL_LINKS\.SCHEDULE_CONSULTATION\}[^>]*btn btn-secondary/);
  });

  // Control: a row whose primary button is the scheduler is told apart from the real one.
  it('the matcher finds no account link in a scheduler-only row', () => {
    const regressed = actions(
      '<section id="get-started"><div class="cta-actions"><a href={EXTERNAL_LINKS.SCHEDULE_CONSULTATION} class="btn btn-primary">x</a></div></section>'
    );
    expect(accountLink(regressed)).toBeUndefined();
  });
});
