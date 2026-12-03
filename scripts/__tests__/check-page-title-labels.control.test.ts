/**
 * Planted controls for check:ci-page-title-labels. Run by the gate's --selftest, or on its own:
 *   npx tsx scripts/__tests__/check-page-title-labels.control.test.ts
 * (vitest does not run at the repository root, so the assertions are plain node:assert.)
 */
import assert from 'node:assert/strict';
import {
  findTitleMismatches,
  type Inputs,
  pageTitle,
  parseTabs,
  verdictRc,
} from '../gates/check-page-title-labels.ts';

const catalogs = {
  nav: { item: { notifications: 'Notifications', account: 'Account' } },
  settings: {
    notificationsPageTitle: 'Notifications',
    oldTitle: 'Communications',
    pageTitle: 'Account',
  },
};
const page = (key: string) =>
  `const { t } = useTranslation('settings');\nexport const P = () => <PageHeader title={t('${key}')} />;`;

const clean: Inputs = {
  tabs: [
    { slug: 'notifications', labelKey: 'nav:item.notifications' },
    { slug: 'account', labelKey: 'nav:item.account' },
  ],
  pages: { notifications: page('notificationsPageTitle'), account: page('pageTitle') },
  catalogs,
};

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  void name;
};

check('CONTROL: matching titles are silent', () => {
  const v = findTitleMismatches(clean);
  assert.deepEqual(v.findings, []);
  assert.equal(verdictRc(v), 0);
});

check('a page title "Communications" under the "Notifications" label fails', () => {
  const v = findTitleMismatches({
    ...clean,
    pages: { ...clean.pages, notifications: page('oldTitle') },
  });
  assert.equal(v.findings.length, 1);
  assert.match(v.findings[0] ?? '', /"Communications".*"Notifications"/);
  assert.equal(verdictRc(v), 1);
});

check('a tab whose title key differs from its label key fails', () => {
  const v = findTitleMismatches({
    ...clean,
    catalogs: { ...catalogs, settings: { ...catalogs.settings, pageTitle: 'Account Settings' } },
  });
  assert.match(v.findings.join('\n'), /"Account Settings".*"Account"/);
});

check(
  'the nearest useTranslation above the header gives the namespace; a label-key title is a finding',
  () => {
    const src = `const { t } = useTranslation('billing');\nfunction A() { const { t: tNav } = useTranslation('nav'); return <PageHeader title={tNav('item.account')} />; }`;
    assert.deepEqual(pageTitle(src), { ns: 'nav', key: 'item.account' });
    const two = `const { t } = useTranslation('billing');\nconst { t, i18n } = useTranslation('settings');\n<PageHeader title={t('pageTitle')} />`;
    assert.deepEqual(pageTitle(two), { ns: 'settings', key: 'pageTitle' });
    // A title built from the tab's own label key is not readable, so it is a finding rather than a vacuous pass.
    assert.equal(pageTitle(`<PageHeader title={tNav(tab('x').labelKey)} />`), null);
  }
);

check('an unreadable page, a missing page and a missing key are findings, not passes', () => {
  const noHeader = findTitleMismatches({
    ...clean,
    pages: { ...clean.pages, account: 'export const P = () => null;' },
  });
  assert.match(noHeader.findings.join('\n'), /no readable <PageHeader/);
  const noFile = findTitleMismatches({ ...clean, pages: { ...clean.pages, account: null } });
  assert.match(noFile.findings.join('\n'), /could not be read/);
  const noPage = findTitleMismatches({
    ...clean,
    pages: { notifications: clean.pages.notifications ?? null },
  });
  assert.match(noPage.findings.join('\n'), /no page in SettingsTabContent/);
  const noKey = findTitleMismatches({
    ...clean,
    pages: { ...clean.pages, account: page('nowhere') },
  });
  assert.match(noKey.findings.join('\n'), /not in the English catalog/);
});

check('zero parsed tabs is CANNOT RUN (77), never a pass', () => {
  assert.equal(verdictRc(findTitleMismatches({ ...clean, tabs: [] })), 77);
  assert.deepEqual(parseTabs('const nothing = 1;'), []);
});

check('parseTabs reads top-level tabs and sub-tabs', () => {
  const src = `tab('usage', 'nav:group.usage', Gauge, x, { sub: [tab('machine-slots', 'nav:item.machineSlots', Server, y)] })`;
  assert.deepEqual(
    parseTabs(src).map((t) => t.slug),
    ['usage', 'machine-slots']
  );
});

check(
  'a duplicate slug keeps the later (top-level) tab; an aliased sibling hook is not the title binding',
  () => {
    const src = `tab('usage', 'nav:item.overview', G, x), tab('usage', 'nav:group.usage', G, x)`;
    assert.deepEqual(parseTabs(src), [{ slug: 'usage', labelKey: 'nav:group.usage' }]);
    const page2 = `const { t } = useTranslation('settings');\nconst { t: tLegal } = useTranslation('legal');\n<PageHeader title={t('pageTitle')} />`;
    assert.deepEqual(pageTitle(page2), { ns: 'settings', key: 'pageTitle' });
  }
);

console.log(`check-page-title-labels controls: ${n} passed`);
