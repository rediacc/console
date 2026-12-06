// The one English-only declaration. validate-content.js and validate-translation-freshness.js both read it. Every entry is permanent by declaration and carries the reason the page stays English; a page that only lacks translations so far is not an entry. scripts/__tests__/english-only.test.ts refuses the word "pending" in a reason and any entry whose 12 locale copies all exist.
// path is relative to src/content/<collection>/en/; a trailing slash names a directory.
export const ENGLISH_ONLY = [
  {
    collection: 'docs',
    path: 'cli/',
    reason: 'generated from the CLI --help output, which cannot be translated line by line',
  },
  {
    collection: 'blog',
    path: 'fork-a-running-kubernetes-cluster.md',
    reason: 'the 12 locale copies are written by SF12 of PLAN-sma-foundation, which deletes this entry in the same commit',
  },
];

export function englishOnlyPaths(collection) {
  return ENGLISH_ONLY.filter((e) => e.collection === collection).map((e) => e.path);
}

// relPath is relative to the collection's en directory.
export function isEnglishOnly(collection, relPath) {
  return englishOnlyPaths(collection).some((p) => relPath.startsWith(p));
}
