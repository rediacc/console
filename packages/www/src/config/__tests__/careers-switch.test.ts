import { SITE_LOCALES } from '@rediacc/locales';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import Footer from '../../components/Footer';
import {
  careersEnabled,
  careersOn,
  careersRobots,
  careersRoleStaticPaths,
  careersStaticPaths,
  isCareersPath,
  sitemapIncludes,
} from '../careers-switch';

const SITE = 'https://www.example.test';
const footer = () =>
  renderToStaticMarkup(
    React.createElement(Footer, { lang: 'en', newsletter: null, placeMenu: null })
  );

beforeAll(() => {
  vi.stubGlobal('__APP_VERSION__', '0.0.0-test');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the careers build switch', () => {
  it('is off only for an explicit false or 0; anything else is on', () => {
    for (const value of ['false', 'FALSE', '0']) expect(careersEnabled(value), value).toBe(false);
    for (const value of [undefined, '', 'true', '1', 'yes']) {
      expect(careersEnabled(value), String(value)).toBe(true);
    }
  });

  it('reads PUBLIC_CAREERS_ENABLED and defaults to on', () => {
    vi.stubEnv('PUBLIC_CAREERS_ENABLED', '');
    expect(careersOn()).toBe(true);
    vi.stubEnv('PUBLIC_CAREERS_ENABLED', 'false');
    expect(careersOn()).toBe(false);
  });

  it('builds no careers page while off', () => {
    expect(careersStaticPaths(false)).toEqual([]);
    expect(careersRoleStaticPaths(['a'], false)).toEqual([]);
  });

  it('builds every locale, and every role in it, while on', () => {
    expect(careersStaticPaths(true)).toEqual(SITE_LOCALES.map((lang) => ({ params: { lang } })));
    const roles = careersRoleStaticPaths(['a', 'b'], true);
    expect(roles).toHaveLength(SITE_LOCALES.length * 2);
    expect(roles).toContainEqual({ params: { lang: 'de', role: 'b' } });
  });

  it('knows the careers pages by path, and no look-alike', () => {
    for (const path of ['/en/work-with-us', '/de/work-with-us/', '/ar/work-with-us/referral']) {
      expect(isCareersPath(path), path).toBe(true);
    }
    for (const path of ['/en/work-with-us-today', '/en/docs/work-with-repo', '/en/partners']) {
      expect(isCareersPath(path), path).toBe(false);
    }
  });

  it('marks careers pages noindex while off, and leaves every other page alone', () => {
    expect(careersRobots('/en/work-with-us', 'index, follow', false)).toBe('noindex, nofollow');
    expect(careersRobots('/en/work-with-us', 'index, follow', true)).toBe('index, follow');
    expect(careersRobots('/en/partners', 'index, follow', false)).toBe('index, follow');
  });
});

describe('the sitemap filter', () => {
  it('drops careers pages while off and keeps them while on', () => {
    for (const url of [`${SITE}/en/work-with-us`, `${SITE}/tr/work-with-us/agent`]) {
      expect(sitemapIncludes(url, false), url).toBe(false);
      expect(sitemapIncludes(url, true), url).toBe(true);
    }
    expect(sitemapIncludes(`${SITE}/en/partners`, false)).toBe(true);
    expect(sitemapIncludes(`${SITE}/`, false)).toBe(true);
  });
});

describe('the footer', () => {
  it('holds no careers link while off', () => {
    vi.stubEnv('PUBLIC_CAREERS_ENABLED', 'false');
    expect(footer()).not.toContain('work-with-us');
  });

  it('links the careers page while on', () => {
    // Its label enters the catalog later, so the translator warns here.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('PUBLIC_CAREERS_ENABLED', 'true');
    expect(footer()).toContain('href="/en/work-with-us"');
  });
});
