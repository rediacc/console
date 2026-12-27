/** The app packages that rdc carries, and what a list, a page, a chat or a form may read of them. */

import {
  type Blueprint,
  type BlueprintAsk,
  type BlueprintListRow,
  type BlueprintShowView,
  blueprintList,
  blueprintSchema,
  blueprintShowView,
  findBlueprint,
} from '@rediacc/shared/blueprint';
import { BLUEPRINTS } from '../../templates/embedded.generated.js';
import { BlueprintRefusal, say } from './install-texts.js';

export interface CatalogueEntry {
  /** The word a command takes, such as `uptime-kuma`. */
  slug: string;
  blueprint: Blueprint;
  /** The fixed files, by their name in `files/`. */
  files: Readonly<Record<string, string>>;
}

type Packages = Readonly<Record<string, { manifest: string; files: Record<string, string> }>>;

/** Reads packages from their embedded form. A manifest the schema refuses throws. */
export const readPackages = (packages: Packages): CatalogueEntry[] =>
  Object.entries(packages).map(([slug, { manifest, files }]) => ({
    slug,
    blueprint: blueprintSchema.parse(JSON.parse(manifest)),
    files,
  }));

let embedded: readonly CatalogueEntry[] | undefined;

/** The packages of this rdc, read once. */
export function catalogue(): readonly CatalogueEntry[] {
  embedded ??= readPackages(BLUEPRINTS);
  return embedded;
}

const blueprintsOf = (apps: readonly CatalogueEntry[]) => apps.map((app) => app.blueprint);

/** One row for each app on offer. */
export const listApps = (apps = catalogue()): BlueprintListRow[] =>
  blueprintList(blueprintsOf(apps));

/** The app a word means, in any spelling, on offer or not. */
export function findApp(word: string, apps = catalogue()): CatalogueEntry | undefined {
  const found = findBlueprint(blueprintsOf(apps), word);
  return apps.find((app) => app.blueprint === found);
}

/** The words `blueprint install` takes. */
export const offeredWords = (apps = catalogue()): string[] =>
  apps.filter((app) => !app.blueprint.notOffered).map((app) => app.slug);

function unknownApp(apps: readonly CatalogueEntry[]): BlueprintRefusal {
  const words = offeredWords(apps);
  const message =
    words.length > 0 ? say('refused.APP', { words: words.join(', ') }) : say('refused.NO_APPS');
  return new BlueprintRefusal('APP', message, {
    as: 'NOT_FOUND',
    next: { key: 'next.list', run: 'rdc blueprint list' },
  });
}

/** What may be shown about one app. An unknown word is refused with the words that exist. */
export function showApp(word: string, apps = catalogue()): BlueprintShowView {
  const app = findApp(word, apps);
  if (!app) throw unknownApp(apps);
  return blueprintShowView(app.blueprint);
}

/** Refuses an app that cannot be installed, with the reason of its package. */
export function assertOffered({ blueprint }: CatalogueEntry): void {
  if (!blueprint.notOffered) return;
  throw new BlueprintRefusal(
    'NOT_OFFERED',
    say('refused.NOT_OFFERED', { app: blueprint.name, reason: blueprint.notOffered }),
    { next: { key: 'next.list', run: 'rdc blueprint list' } }
  );
}

/** The app a word means, for an install. */
export function offeredApp(word: string, apps = catalogue()): CatalogueEntry {
  const app = findApp(word, apps);
  if (!app) throw unknownApp(apps);
  assertOffered(app);
  return app;
}

/** The questions of an app in their order; undefined for an app that cannot be installed. */
export function installAsks(word: string, apps = catalogue()): readonly BlueprintAsk[] | undefined {
  const app = findApp(word, apps);
  return app && !app.blueprint.notOffered ? app.blueprint.asks : undefined;
}
