// The one English-only declaration. validate-content.js and validate-translation-freshness.js both read it. Every entry is permanent by declaration and carries the reason the page stays English; a page that only lacks translations so far is not an entry. scripts/__tests__/english-only.test.ts refuses the word "pending" in a reason and any entry whose copies in the other languages all exist.
// path is relative to src/content/<collection>/en/; a trailing slash names a directory.
export const ENGLISH_ONLY = [
  {
    collection: 'docs',
    path: 'cli/',
    reason: 'generated from the CLI --help output, which cannot be translated line by line',
  },
];

export function englishOnlyPaths(collection) {
  return ENGLISH_ONLY.filter((e) => e.collection === collection).map((e) => e.path);
}

// relPath is relative to the collection's en directory.
export function isEnglishOnly(collection, relPath) {
  return englishOnlyPaths(collection).some((p) => relPath.startsWith(p));
}
