/** A form as it was meant: repaired where there is no doubt, and left alone everywhere else. */
import { describe, expect, it } from 'vitest';
import { meantForm as meant } from '../form-meant.js';
import { askFormSchemaFor } from '../form-schema.js';

/** No app is on offer and no repository is there, unless a case says so. */
const NOTHING = { apps: [], machines: new Set<string>(), repositories: new Set<string>() };
const meantForm = (input: unknown, known: Parameters<typeof meant>[1] = NOTHING) =>
  meant(input, known);
const askFormSchema = askFormSchemaFor(() => NOTHING);
const install = (values: Record<string, unknown>) => ({ pathKey: 'blueprint install', values });
const form = (commands: unknown[], links?: unknown) => ({
  title: 'x',
  commands,
  ...(links ? { links } : {}),
});
const ref = (command: number, field: string) => ({ command, field });

describe('meantForm', () => {
  it('drops links where one command has nobody to share with, and the form then stands', async () => {
    const asked = form([install({ app: 'mail', machine: '' })], [[ref(0, 'machine')]]);
    expect(meantForm(asked)).toEqual(form([install({ app: 'mail', machine: '' })]));
    expect(await askFormSchema.validate?.(asked)).toMatchObject({ success: true });
  });

  it('keeps the links of two commands', () => {
    const two = [install({ app: 'mail' }), { pathKey: 'repo up', values: { ref: 'mail' } }];
    const asked = form(two, [[ref(0, 'repo'), ref(1, 'ref')]]);
    expect(meantForm(asked)).toEqual(asked);
  });

  it('makes one of the same install written twice, with every answer of both', () => {
    const asked = form([
      install({ app: 'nextcloud', machine: 'prod-1', repo: '' }),
      install({ app: 'nextcloud', machine: '', repo: 'files', 'answer-domain': '' }),
    ]);
    const values = { app: 'nextcloud', machine: 'prod-1', repo: 'files', 'answer-domain': '' };
    expect(meantForm(asked)).toEqual(form([install(values)]));
  });

  it('makes one of an install in many parts, and takes its app from its own words', () => {
    const known = {
      apps: ['uptime-kuma', 'mail'],
      machines: new Set<string>(),
      repositories: new Set(['uptime-kuma']),
    };
    const part = (values: object) => ({ ...install({ ...values }), heading: 'Uptime Kuma' });
    const asked = form([part({ machine: 'prod-1' }), part({ repo: '' }), part({ size: '5G' })]);
    const values = { app: 'uptime-kuma', machine: 'prod-1', repo: 'uptime-kuma-2', size: '5G' };
    expect(meantForm(asked, known)).toEqual(form([{ ...install(values), heading: 'Uptime Kuma' }]));
  });

  it('leaves a field open where its description stands in place of an answer', () => {
    const known = {
      apps: ['wordpress'],
      machines: new Set<string>(),
      repositories: new Set<string>(),
    };
    const copied = { description: 'On which machine?', type: 'string' };
    const asked = form([install({ app: copied, machine: copied, repo: copied, size: '5G' })]);
    expect(meantForm({ ...asked, title: 'Set up WordPress' }, known)).toEqual({
      ...form([install({ app: 'wordpress', repo: 'wordpress', size: '5G' })]),
      title: 'Set up WordPress',
    });
  });

  it('takes an answer out of its wrapping, and a machine out of the description of its field', () => {
    const known = {
      apps: ['mail', 'wiki'],
      machines: new Set(['prod-1']),
      repositories: new Set<string>(),
    };
    const wrapped = install({
      app: { value: 'mail', label: 'App' },
      machine: { description: 'prod-1' },
      repo: { value: 'post' },
      size: { description: 'prod-9' },
    });
    expect(meantForm(form([wrapped]), known)).toEqual(
      form([install({ app: 'mail', machine: 'prod-1', repo: 'post' })])
    );
  });

  it('drops the making of the repository that the install makes itself', () => {
    const given = install({ app: 'mail', machine: 'prod-1', repo: 'post', size: {} });
    const create = (name: string, machine = 'prod-1') => ({
      pathKey: 'repo create',
      values: { name, machine },
    });
    const links = [
      [
        { command: 0, field: 'repo' },
        { command: 1, field: 'name' },
      ],
    ];
    const alone = form([install({ app: 'mail', machine: 'prod-1', repo: 'post' })]);
    expect(meantForm({ ...form([given, create('post')]), links })).toEqual(alone);
    for (const other of [create('files'), create('post', 'prod-2')]) {
      expect(meantForm(form([given, other]))).toMatchObject({ commands: [{}, other] });
    }
  });

  it('names a new repository after its app, and leaves a name that is there', () => {
    const known = { apps: ['mail'], machines: new Set<string>(), repositories: new Set<string>() };
    expect(meantForm(form([install({ app: 'mail', repo: '' })]), known)).toEqual(
      form([install({ app: 'mail', repo: 'mail' })])
    );
    const named = form([install({ app: 'mail', repo: 'post' })]);
    expect(meantForm(named, known)).toEqual(named);
  });

  it.each([
    ['no app', 'Set something up'],
    ['two apps', 'Mail and Uptime Kuma'],
    ['a part of another word', 'E-mails for all'],
  ])('leaves the app open where the words name %s', (_what, title) => {
    const known = {
      apps: ['uptime-kuma', 'mail'],
      machines: new Set<string>(),
      repositories: new Set<string>(),
    };
    const asked = { ...form([install({ machine: '' })]), title };
    expect(meantForm(asked, known)).toEqual(asked);
  });

  it.each([
    ['another app', { app: 'mail', machine: 'prod-1' }],
    ['another machine', { app: 'nextcloud', machine: 'prod-2' }],
  ])('leaves two installs that name %s', (_what, other) => {
    const asked = form([install({ app: 'nextcloud', machine: 'prod-1' }), install(other)]);
    expect(meantForm(asked)).toEqual(asked);
  });

  it('reads a command by the name of its tool, and an answer with the wrong stroke', () => {
    const written = { app: 'wordpress', answer_site_title: 'My blog', answer_reach: 'Nobody yet' };
    const asked = form([{ pathKey: 'blueprint_install', values: written }]);
    const values = {
      app: 'wordpress',
      'answer-site_title': 'My blog',
      'answer-reach': 'Nobody yet',
    };
    expect(meantForm(asked)).toEqual(form([install(values)]));
    expect(meantForm(form([{ pathKey: 'repo_create', values: {} }]))).toEqual(
      form([{ pathKey: 'repo create', values: {} }])
    );
    for (const pathKey of ['blueprint install wordpress', 'blueprint_install wordpress']) {
      expect(meantForm(form([{ pathKey, values: { machine: 'm1' } }]))).toEqual(
        form([install({ machine: 'm1', app: 'wordpress' })])
      );
    }
    // The field says which app when both are there; the check judges it.
    expect(
      meantForm(form([{ pathKey: 'blueprint install mail', values: { app: 'gitlab' } }]))
    ).toEqual(form([install({ app: 'gitlab' })]));
    // No command, in either spelling: the check says so, with the names there are.
    const unknown = form([{ pathKey: 'make_coffee', values: { answer_x: 'y' } }]);
    expect(meantForm(unknown)).toEqual(unknown);
  });

  it.each([[null], ['text'], [{ title: 'x' }], [{ commands: [null, null] }]])(
    'gives %j back as it is',
    (input) => {
      expect(meantForm(input)).toEqual(input);
    }
  );
});
