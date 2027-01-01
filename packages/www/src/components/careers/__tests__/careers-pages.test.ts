import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import {
  CAREERS_ROLE_SLUGS,
  CAREERS_ROLES,
  careersHref,
  careersRole,
} from '../../../config/careers';
import { careersRoleStaticPaths, careersStaticPaths } from '../../../config/careers-switch';

// .astro files cannot be imported under this vitest config, so the pages are read as source.
const src = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const read = (path: string) => readFileSync(src(path), 'utf8');

const HUB = 'pages/[lang]/work-with-us.astro';
const ROLE = 'pages/[lang]/work-with-us/[role].astro';
const COMPONENTS = readdirSync(src('components/careers'))
  .filter((name) => name.endsWith('.astro'))
  .map((name) => `components/careers/${name}`);
const SOURCES = [HUB, ROLE, ...COMPONENTS];

const NS = 'pages.workWithUs';
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function at(node: Json | undefined, path: string): Json | undefined {
  return path
    .split('.')
    .reduce<Json | undefined>(
      (current, key) =>
        current && typeof current === 'object' && !Array.isArray(current)
          ? current[key]
          : undefined,
      node
    );
}

function strings(node: Json | undefined): string[] {
  if (typeof node === 'string') return [node];
  if (node && typeof node === 'object') return Object.values(node).flatMap(strings);
  return [];
}

/** Paths of every value a page can ask for: an array is read whole, so it is one leaf. */
function leaves(node: Json | undefined, path: string): string[] {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return [path];
  return Object.entries(node).flatMap(([key, value]) => leaves(value, `${path}.${key}`));
}

const catalogOf = (lang: string) => JSON.parse(read(`i18n/translations/${lang}.json`)) as Json;

const catalog = catalogOf('en');
const area = at(catalog, NS);

interface Call {
  fn: string;
  key: string;
}

/** Every key a source asks for, with `${NS}` filled in and `${role.id}` expanded to each role. */
function calls(source: string): Call[] {
  return [...source.matchAll(/\b(t|ta|to)\(\s*(['"`])([^'"`]+)\2/g)].flatMap(([, fn, , raw]) => {
    const key = raw.replace('${ns}', NS);
    return key.includes('${role.id}')
      ? CAREERS_ROLES.map((role) => ({ fn, key: key.replace('${role.id}', role.id) }))
      : [{ fn, key }];
  });
}
const allCalls = () => SOURCES.flatMap((path) => calls(read(path)));

describe('careers routes', () => {
  it('has no route while the switch is off', () => {
    expect(careersStaticPaths(false)).toEqual([]);
    expect(careersRoleStaticPaths(CAREERS_ROLE_SLUGS, false)).toEqual([]);
  });

  it('has two listings in every locale while it is on', () => {
    expect(careersRoleStaticPaths(CAREERS_ROLE_SLUGS, true)).toHaveLength(SITE_LOCALES.length * 2);
  });

  it('builds both pages through the switch only', () => {
    expect(read(HUB)).toMatch(/export const getStaticPaths = \(\) => careersStaticPaths\(\);/);
    expect(read(ROLE)).toMatch(
      /export const getStaticPaths = \(\) => careersRoleStaticPaths\(CAREERS_ROLE_SLUGS\);/
    );
    expect(existsSync(src('pages/work-with-us.astro'))).toBe(false);
  });

  it('resolves a role by its address and refuses any other', () => {
    expect(careersRole('referral-partner').id).toBe('referral');
    expect(careersHref('de', 'agent')).toBe('/de/work-with-us/sales-agent');
    expect(careersHref('de')).toBe('/de/work-with-us');
    expect(() => careersRole('employee')).toThrow('Unknown careers role');
  });
});

describe('careers pages', () => {
  it('carry no job structured data', () => {
    for (const path of SOURCES) expect(read(path), path).not.toMatch(/JobPosting/i);
  });

  it('show the four facts before every other section of a listing', () => {
    const listing = read('components/careers/RoleListing.astro');
    const facts = listing.indexOf('<CareersFacts');
    expect(facts).toBeGreaterThan(-1);
    expect(listing.slice(listing.indexOf('</header>'), facts)).not.toMatch(
      /<section|<Referral|<Agent/
    );
  });

  it('read every key by a name this test can follow', () => {
    for (const { key } of allCalls()) expect(key).not.toContain('${');
    expect(allCalls().length).toBeGreaterThan(40);
  });
});

describe('careers copy', () => {
  it('holds every key the pages use, in the shape they use it', () => {
    for (const { fn, key } of allCalls()) {
      const value = at(catalog, key);
      if (fn === 't') expect(typeof value, key).toBe('string');
      else expect(Array.isArray(value) && value.length > 0, key).toBe(true);
    }
  });

  it('holds no key the pages do not use', () => {
    const used = new Set(allCalls().map(({ key }) => key));
    const unused = leaves(area, NS).filter((path) => !used.has(path));
    expect(unused).toEqual([]);
  });

  it('explains each role in four steps', () => {
    for (const { id } of CAREERS_ROLES) expect(at(area, `roles.${id}.steps`)).toHaveLength(4);
  });

  it('makes no income claim, sets no pressure and names no other forbidden thing', () => {
    const forbidden = [
      /\bup to\b/i,
      /\b(per|a|each|every) month\b|\bmonthly\b/i,
      /\bpassive income\b|\bguarantee/i,
      /\bhurry\b|\blast chance\b|\bact now\b|\bright now\b|\bonly \d+\b|\blimited\b|\bdeadline\b|\bspots?\b/i,
      /%|\bpercent\b/i,
      /[\u2013\u2014]/,
    ];
    for (const text of strings(area)) {
      for (const pattern of forbidden) expect(text).not.toMatch(pattern);
    }
  });

  it('states one amount, on the referral listing', () => {
    const money = /[$€£¥]|\b(USD|EUR|dollars?|euros?)\b|\d{3,}/i;
    expect(strings(area).filter((text) => money.test(text))).toEqual(['$300']);
    expect(at(area, 'roles.referral.example.fee')).toBe('$300');
  });

  it('keeps that one amount in every translated catalog', () => {
    for (const lang of SITE_LOCALES) {
      const translated = at(catalogOf(lang), NS);
      const withMoney = strings(translated).filter((text) => /[$€£¥]|\d{3,}/.test(text));
      expect(withMoney, lang).toHaveLength(1);
      expect(withMoney[0], lang).toContain('300');
    }
  });
});
