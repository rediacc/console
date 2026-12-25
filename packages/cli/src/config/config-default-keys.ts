/** The keys that `config set` and `config clear` take, each with its field in the `defaults` section of the config. */
export const CONFIG_DEFAULT_KEYS = {
  language: 'language',
  'datastore-size': 'datastoreSize',
  'prune-grace-days': 'pruneGraceDays',
} as const;

export type ConfigDefaultField = (typeof CONFIG_DEFAULT_KEYS)[keyof typeof CONFIG_DEFAULT_KEYS];
