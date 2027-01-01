import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './lib/paths.js';

/** Kept as a named export because two rules import it under this name. */
export const ROOT_DIR = REPO_ROOT;

const cachedResourcesByDir = new Map();

const loadResources = (localeDir) => {
  const resources = new Map();
  if (!fs.existsSync(localeDir)) {
    return resources;
  }

  const files = fs.readdirSync(localeDir);
  files.forEach((file) => {
    if (!file.endsWith('.json')) return;
    const namespace = path.basename(file, '.json');
    const filePath = path.join(localeDir, file);
    try {
      const contents = fs.readFileSync(filePath, 'utf8');
      resources.set(namespace, JSON.parse(contents));
    } catch {
      resources.set(namespace, null);
    }
  });

  return resources;
};

export const getResources = (localeDir) => {
  let cached = cachedResourcesByDir.get(localeDir);
  if (!cached) {
    cached = loadResources(localeDir);
    cachedResourcesByDir.set(localeDir, cached);
  }
  return cached;
};

export const getStringValue = (node) => {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }
  return null;
};

export const splitKey = (key) => {
  const colonIndex = key.indexOf(':');
  if (colonIndex === -1) {
    return { namespace: null, path: key };
  }
  return {
    namespace: key.slice(0, colonIndex),
    path: key.slice(colonIndex + 1),
  };
};

export const isNotTranslationKey = (key) => {
  if (key.startsWith('shared:')) return true;
  if (key.startsWith('node:')) return true;
  if (key === 'command:*') return true;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(key)) return true;
  if (/^[YMDHhmsaAzZT\-/:.\s]+$/.test(key)) return true;
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?Z?$/.test(key)) return true;
  if (/^\s*[[{]/.test(key)) return true;
  if (/^\[.+\]\s/.test(key)) return true;
  if (/^[\d\s.,;:!?-]+$/.test(key)) return true;
  if (/^-/.test(key)) return true;
  return false;
};

/** Whether `segments` resolve in a locale resource. i18next's `ignoreJSONStructure` (on by default) also resolves a key stored flat with its dots, whole or part-way down the tree, so a prefix of the segments may be one literal key (`"animations.cowClone.fork": "Fork"` beside nested objects). */
export const hasPath = (resource, segments) => {
  if (!resource || typeof resource !== 'object') return false;
  for (let take = segments.length; take >= 1; take--) {
    const head = segments.slice(0, take).join('.');
    if (!Object.hasOwn(resource, head)) continue;
    if (take === segments.length) return true;
    if (hasPath(resource[head], segments.slice(take))) return true;
  }
  return false;
};
