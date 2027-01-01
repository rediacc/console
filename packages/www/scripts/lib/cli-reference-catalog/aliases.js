export const LOCAL_GROUPS = [
  'config',
  'datastore',
  'machine',
  'cluster',
  'mcp',
  'repo',
  'blueprint',
  'job',
  'incident',
  'forensics',
  'backup',
  'vscode',
  'term',
  'shortcuts',
  'auth',
  'plan',
  'notices',
  'vault',
  'provider',
  'server',
  'update',
  'preview',
  'legal',
  'version',
  'doctor',
  'advisory',
  'stack',
  'feedback',
  'tools',
  'ops',
  'serve',
  'completion',
  'telemetry',
];

// ---------- Renamed command paths ----------
//
// The CLI renamed `legal credits` and `server cert` without moving their locale keys: a renamed command keeps the key path its description and options were written under. DOC_ALIASES maps each renamed doc path to the real key path, and `tk` resolves any doc path to its key path by the longest matching prefix.
const DOC_ALIASES = {};

export function tk(docPath) {
  let best = null;
  for (const prefix of Object.keys(DOC_ALIASES)) {
    if (docPath === prefix || docPath.startsWith(`${prefix}.`)) {
      if (best === null || prefix.length > best.length) best = prefix;
    }
  }
  return best === null ? docPath : DOC_ALIASES[best] + docPath.slice(best.length);
}

/** Rebuild the doc view of cli.json commands under the current command paths, and fill DOC_ALIASES. */
export function rerootCommands(commands) {
  const view = { ...commands };
  const clone = (value) => structuredClone(value);
  const get = (dotPath) => dotPath.split('.').reduce((node, part) => node?.[part], commands);
  const group = (name, children, groupNode = commands[name]) => {
    const node = { description: groupNode.description };
    for (const [docKey, realPath] of Object.entries(children)) {
      node[docKey] = clone(get(realPath));
      DOC_ALIASES[`${name}.${docKey}`] = realPath;
    }
    view[name] = node;
  };

  group('legal', { terms: 'legal', credits: 'credits' });
  view.notices = { description: commands.notices.description };
  DOC_ALIASES['legal.terms'] = 'legal';

  const server = clone(commands.server);
  const licence = server.licence;
  delete server.licence;
  const apply = clone(licence);
  delete apply.mint;
  server.cert = {
    description: commands.server.cert.description,
    apply,
    mint: clone(licence.mint),
  };
  DOC_ALIASES['server.cert.mint'] = 'server.licence.mint';
  DOC_ALIASES['server.cert.apply'] = 'server.licence';
  view.server = server;

  return view;
}
