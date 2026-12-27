/** A form as it was meant: repaired where there is no doubt, and left alone everywhere else. */
import { describe, expect, it } from 'vitest';
import { meantForm } from '../form-meant.js';
import { askFormSchema } from '../form-schema.js';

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
