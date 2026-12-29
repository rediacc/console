import { describe, expect, it } from 'vitest';
import {
  appSetupSchema,
  type BlueprintSource,
  blueprintList,
  blueprintListRow,
  blueprintSchema,
  blueprintShowView,
  blueprintSlug,
  EXAM_QUESTIONS,
  findBlueprint,
} from '../manifest.js';
import { DIGEST, mailSource, observabilitySource, webSource } from './fixtures.js';

/** Every sentence the schema answers with; empty when it accepts. */
function refusals(source: unknown): string[] {
  const result = blueprintSchema.safeParse(source);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

/** The web example with one change. */
function changed(change: (source: BlueprintSource) => unknown): BlueprintSource {
  const source = webSource();
  change(source);
  return source;
}

const refusedFor = (change: (source: BlueprintSource) => unknown): string =>
  refusals(changed(change)).join('\n');

describe('the examples', () => {
  it.each([
    ['web with database', webSource],
    ['several programs, one public', observabilitySource],
    ['ordered steps, several public ports', mailSource],
  ])('accepts %s', (_name, source) => {
    expect(refusals(source())).toEqual([]);
  });
});

describe('the three planted manifests', () => {
  it('refuses an image without digest', () => {
    expect(
      refusedFor((s) => {
        Object.assign(s.blocks[1], { image: 'wordpress:6.9' });
      })
    ).toContain('An image needs its digest, as in name:1.2@sha256:...');
  });

  it('refuses a public port without a health check', () => {
    expect(
      refusedFor((s) => {
        s.blocks = s.blocks.filter((b) => b.use !== 'health');
      })
    ).toContain('The program "app" has a public port and needs a health check.');
  });

  it('refuses a public extra port without a health check', () => {
    const source = mailSource();
    source.blocks = source.blocks.filter((b) => b.use !== 'health');
    expect(refusals(source).join()).toContain('has a public port and needs a health check');
  });

  it('refuses a manifest that keeps no folder', () => {
    const source = observabilitySource();
    for (const block of source.blocks) if ('kept' in block) delete block.kept;
    expect(refusals(source).join('\n')).toContain('A blueprint needs at least one kept folder.');
  });
});

describe('a setup that code makes for an app outside the list', () => {
  const setupOf = ({ asks, blocks, firstAdmin, steps }: BlueprintSource) => ({
    ...{ asks, blocks, firstAdmin },
    ...(steps ? { steps } : {}),
  });
  const saidOf = (source: BlueprintSource) => {
    const result = appSetupSchema.safeParse(setupOf(source));
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('needs no health check and no kept folder', () => {
    const source = observabilitySource();
    source.blocks = source.blocks.filter((b) => b.use !== 'health');
    for (const block of source.blocks) if ('kept' in block) delete block.kept;
    expect(saidOf(source)).toEqual([]);
  });

  /** Its web program with one more field, or another value for one. */
  const withField = (field: object) =>
    changed((s) => {
      for (const block of s.blocks) if (block.use === 'web') Object.assign(block, field);
    });

  it.each([
    ['more rights', { privileged: true }],
    ['a single right', { cap_add: ['NET_ADMIN'] }],
    ['a device', { devices: ['/dev/kvm'] }],
    ['the network of the machine', { network_mode: 'host' }],
    ['the processes of the machine', { pid: 'host' }],
    ['a mount of its own', { volumes: ['/:/host'] }],
    ['a port of its own', { ports: ['22:22'] }],
    ['a label of its own', { labels: { 'rediacc.tcp_ports': '22' } }],
    ['a file of settings', { env_file: '/etc/environment' }],
    ['the socket of Docker', { kept: [{ folder: 'x', in: '/var/run/docker.sock' }] }],
    ['a folder of the system', { kept: [{ folder: 'x', in: '/proc/sys' }] }],
    ['a way out of its folder', { kept: [{ folder: '../x', in: '/data' }] }],
    ['an image without its digest', { image: 'maker/app:1.2' }],
    ['a setting of the engine', { env: { REDIACC_NETWORK_ID: '1' } }],
    ['a user by name', { user: 'root' }],
  ])('is refused with %s, like a package', (_what, field) => {
    expect(saidOf(withField(field))).not.toEqual([]);
    expect(refusals(withField(field))).not.toEqual([]);
  });

  it('is refused with a second public page and with a port opened twice', () => {
    const second = changed((s) => {
      const web = s.blocks.find((block) => block.use === 'web');
      if (web) s.blocks.push({ ...web, id: 'other', kept: undefined });
    });
    expect(saidOf(second).join()).toContain('Only one program may have the public web page.');
    const twice = mailSource();
    const open = twice.blocks.find((block) => block.use === 'extra_port' && block.public);
    if (open) twice.blocks.push(open);
    expect(saidOf(twice).join()).toContain('is used twice');
  });

  it('is held to every other rule', () => {
    const source = changed((s) => {
      s.blocks = s.blocks.filter((b) => b.use !== 'passwords');
    });
    expect(saidOf(source).join()).toContain('is not made by any block');
  });
});

describe('limits of the fields the model reads', () => {
  const phrases = (n: number) => Array.from({ length: n }, (_, i) => `phrase ${i}`);
  const asks = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `extra_${i}`, label: `Question ${i}` }));

  it.each<[string, (s: BlueprintSource) => void, (s: BlueprintSource) => void]>([
    ['does: 90 characters', (s) => (s.does = 'x'.repeat(90)), (s) => (s.does = 'x'.repeat(91))],
    ['saidAs: 8 phrases', (s) => (s.saidAs = phrases(8)), (s) => (s.saidAs = phrases(9))],
    [
      'asks: 5 questions',
      (s) => (s.asks = [...s.asks, ...asks(5 - s.asks.length)]),
      (s) => (s.asks = [...s.asks, ...asks(6 - s.asks.length)]),
    ],
    ['name: 40 characters', (s) => (s.name = 'x'.repeat(40)), (s) => (s.name = 'x'.repeat(41))],
    [
      'notOffered: one sentence',
      (s) => (s.notOffered = 'It needs more than 10.5 GB.'),
      (s) => (s.notOffered = 'It is large. It is slow.'),
    ],
    [
      'an ask label: 120 characters',
      (s) => (s.asks[0].label = 'x'.repeat(120)),
      (s) => (s.asks[0].label = 'x'.repeat(121)),
    ],
    [
      'an ask: 8 choices',
      (s) => Object.assign(s.asks[0], { choices: phrases(8), default: undefined }),
      (s) => Object.assign(s.asks[0], { choices: phrases(9), default: undefined }),
    ],
    ['memory above zero', (s) => (s.needs.memoryGb = 0.5), (s) => (s.needs.memoryGb = 0)],
    ['disk above zero', (s) => (s.needs.diskGb = 1), (s) => (s.needs.diskGb = 0)],
  ])('%s', (_name, atLimit, over) => {
    expect(refusals(changed(atLimit))).toEqual([]);
    expect(refusals(changed(over))).not.toEqual([]);
  });

  it.each([
    ['kind', { kind: 'cluster' }],
    ['domain', { needs: { memoryGb: 1, diskGb: 5, domain: 'no' } }],
    ['null', { notOffered: null }],
    ['an unknown field', { recommended: false }],
  ])('refuses a value outside the list: %s', (_name, change) => {
    expect(refusals({ ...webSource(), ...change })).not.toEqual([]);
  });

  it('refuses "secret: false", a default outside the choices and a secret with a default', () => {
    const withAsk = (ask: object) =>
      refusals({
        ...webSource(),
        asks: [...webSource().asks, { id: 'one', label: 'One', ...ask }],
      });
    expect(withAsk({ secret: true })).toEqual([]);
    expect(withAsk({ secret: false })).not.toEqual([]);
    expect(withAsk({ choices: ['a', 'b'], default: 'c' })).toEqual([
      'The default of the question "one" is not one of its choices.',
    ]);
    expect(withAsk({ secret: true, default: 'x' })).toEqual([
      'The question "one" is secret and takes neither choices nor a default.',
    ]);
  });
});

describe('the answers follow the exam letter by letter', () => {
  it('has the ids of the exam, in its order', () => {
    expect(EXAM_QUESTIONS.map((q) => q.id)).toEqual([
      'image',
      'image_by',
      'reach',
      'web_port',
      'ports',
      'database',
      'helpers',
      'data',
      'first_admin',
      'signup_open',
      'public_address',
      'memory',
      'accept_licence',
      'buy_licence',
      'needs_mail',
      'extra_rights',
      'needs_graphics_card',
      'names',
    ]);
    expect(Object.keys(webSource().answers)).toEqual(EXAM_QUESTIONS.map((q) => q.id));
  });

  it.each(EXAM_QUESTIONS.filter((q) => 'of' in q && q.kind === 'one'))(
    'takes only the values of $id',
    (question) => {
      const answer = (value: string) =>
        blueprintSchema.shape.answers.safeParse({ ...webSource().answers, [question.id]: value });
      for (const value of 'of' in question ? question.of : []) {
        expect(answer(value).success).toBe(true);
      }
      expect(answer('something').success).toBe(false);
    }
  );

  it.each([
    ['database', ['mysql']],
    ['database', ['none', 'postgresql']],
    ['helpers', ['cron']],
    ['extra_rights', 'some'],
    ['names', { host: 'DB_HOST' }],
    ['ports', ['22']],
    ['ports', ['70000/tcp']],
    ['image', 'wordpress:6.9'],
    ['data', ['relative/path']],
  ])('refuses %s: %j', (id, value) => {
    expect(
      refusals({ ...webSource(), answers: { ...webSource().answers, [id]: value } })
    ).not.toEqual([]);
  });

  it('refuses answers that differ from the blocks', () => {
    const answers = (change: object) =>
      refusals({ ...webSource(), answers: { ...webSource().answers, ...change } }).join();
    expect(answers({ web_port: 81 })).toContain('The answer web_port differs from the public web');
    expect(answers({ ports: ['22/tcp'] })).toContain('The answer ports differs from the public');
    expect(answers({ data: ['/srv/other'] })).toContain('"/srv/other", which no block keeps');
  });
});

describe('values that could break out are refused', () => {
  const app = (change: object) =>
    refusedFor((s) => {
      Object.assign(s.blocks[1], change);
    });

  it.each([
    ['a folder above the repository', { kept: [{ folder: '../other', in: '/var/www/html' }] }],
    ['a folder with a colon', { kept: [{ folder: 'a:b', in: '/var/www/html' }] }],
    ['a container path with a colon', { kept: [{ folder: 'html', in: '/var/www/html:rw' }] }],
    ['a container path with ..', { kept: [{ folder: 'html', in: '/var/../etc' }] }],
    ['the device folder', { kept: [{ folder: 'html', in: '/dev' }] }],
    ['a fixed file above its folder', { files: [{ file: '../x', in: '/etc/x' }] }],
    ['a fixed file named Rediaccfile', { files: [{ file: 'Rediaccfile', in: '/etc/x' }] }],
    ['a setting name with a space', { env: { 'A B': 'x' } }],
    ['a setting renet makes itself', { env: { SERVICE_IP: 'x' } }],
    ['a setting over two lines', { env: { A: 'x\ny' } }],
    ['a user by name', { user: 'root;id' }],
    ['a program name with a quote', { id: "app'x" }],
    ['a program name the router reserves', { id: 'app--x' }],
    ['port 0', { port: 0 }],
    ['a field for more rights', { privileged: true }],
    ['a field for the network', { network_mode: 'host' }],
    ['an unknown placeholder', { env: { A: '{{secret:db}}' } }],
    ['a password that is not made', { env: { A: '{{password:other}}' } }],
    ['a question that is not asked', { env: { A: '{{ask:other}}' } }],
    ['a password in a command', { command: ['run', '{{password:db}}'] }],
    ['an answer inside a script', { command: ['sh', '-c', 'echo {{ask:site_title}}'] }],
    ['an answer inside a script, joined flags', { command: ['bash', '-ec', '{{ask:site_title}}'] }],
  ])('%s', (_name, change) => {
    expect(app(change)).not.toBe('');
  });

  it('takes an answer as an argument of its own', () => {
    expect(app({ command: ['run', '--title', '{{ask:site_title}}'] })).toBe('');
  });
});

describe('who the app is made for', () => {
  const reach = (value: unknown) => refusedFor((s) => Object.assign(s, { reach: value }));

  it('takes a proposal and what a login breaks, and needs neither', () => {
    expect(reach(undefined)).toBe('');
    expect(reach({ proposes: 'public' })).toBe('');
    expect(reach({ proposes: 'login', breaks: ['git', 'phone apps'] })).toBe('');
  });

  it.each([
    [{}],
    [{ proposes: 'open' }],
    [{ proposes: 'login', breaks: ['printers'] }],
    [{ proposes: 'login', breaks: ['git', 'git'] }],
    [{ proposes: 'login', by: 'us' }],
  ])('refuses %j', (value) => expect(reach(value)).not.toBe(''));
});

describe('the parts fit together', () => {
  it.each<[string, (s: BlueprintSource) => void, string]>([
    [
      'two programs with one name',
      (s) => Object.assign(s.blocks[2], { id: 'app' }),
      'The name "app" is used twice.',
    ],
    [
      'a question with the id of the question on every form',
      (s) => (s.asks[0].id = 'reach'),
      'The name "reach" is kept for the question who will use the app.',
    ],
    [
      'a health check for a program that is missing',
      (s) =>
        s.blocks.push({ use: 'health', program: 'gone', withinSeconds: 60, command: ['true'] }),
      'The program "gone" does not exist.',
    ],
    [
      'a second public web page',
      (s) => {
        s.blocks.push(
          { use: 'web', id: 'two', image: `two:1@${DIGEST}`, port: 81, public: true },
          { use: 'health', program: 'two', withinSeconds: 60, command: ['true'] }
        );
      },
      'Only one program may have the public web page.',
    ],
    [
      'a kind that does not fit',
      (s) => (s.kind = 'web'),
      'The kind "web" does not fit the blocks.',
    ],
    [
      'an admin password that is not made',
      (s) => (s.firstAdmin = { how: 'step', step: 'first-admin', user: 'admin', password: 'gone' }),
      'The password "gone" is not made by any block.',
    ],
    [
      'an admin step that is missing',
      (s) => (s.firstAdmin = { how: 'step', step: 'gone', user: 'admin', password: 'admin' }),
      'The step "gone" does not exist.',
    ],
    [
      'a program that waits for a later one',
      (s) => Object.assign(s.blocks[1], { after: ['cron'] }),
      'The program "app" can only wait for a program named before it, and "cron" is not.',
    ],
  ])('refuses %s', (_name, change, sentence) => {
    expect(refusedFor(change)).toContain(sentence);
  });
});

describe('what the model may see', () => {
  /** One planted word in every builder field that takes a text. */
  const planted = {
    digest: `sha256:${'d'.repeat(64)}`,
    program: 'plantedprogram',
    env: 'planted-setting-value',
    password: 'plantedpassword',
    folder: 'plantedfolder',
    command: 'planted-command',
    step: 'planted-step',
    undo: 'planted-undo',
    phrase: 'planted phrase',
  };

  function plantedBlueprint() {
    const source: BlueprintSource = {
      ...webSource(),
      saidAs: [planted.phrase],
      blocks: [
        { use: 'passwords', ids: [planted.password] },
        {
          use: 'mariadb',
          id: 'db',
          image: `mariadb:11@${planted.digest}`,
          database: 'a',
          user: 'a',
          password: planted.password,
          rootPassword: planted.password,
        },
        {
          use: 'web',
          id: planted.program,
          image: `wordpress:6.9@${planted.digest}`,
          port: 80,
          public: true,
          env: { A: planted.env, B: `{{password:${planted.password}}}` },
          command: [planted.command],
          kept: [{ folder: planted.folder, in: '/var/www/html' }],
        },
        { use: 'health', program: planted.program, withinSeconds: 60, command: [planted.command] },
      ],
      steps: [
        {
          id: planted.step,
          program: planted.program,
          command: [planted.command],
          withinSeconds: 60,
        },
      ],
      firstAdmin: { how: 'step', step: planted.step, user: 'admin', password: planted.password },
      undo: [planted.undo],
    };
    return blueprintSchema.parse(source);
  }

  it('shows none of the builder fields', () => {
    const blueprint = plantedBlueprint();
    const inside = JSON.stringify(blueprint);
    const shown = JSON.stringify([blueprintListRow(blueprint), blueprintShowView(blueprint)]);
    for (const word of Object.values(planted)) {
      expect(inside).toContain(word);
      expect(shown).not.toContain(word);
    }
  });

  it('has exactly the fields of the row and of the view', () => {
    const blueprint = blueprintSchema.parse({ ...webSource(), notOffered: 'It is being tested.' });
    expect(Object.keys(blueprintListRow(blueprint))).toEqual(['name', 'does', 'needs']);
    expect(Object.keys(blueprintShowView(blueprint))).toEqual([
      'name',
      'does',
      'needs',
      'asks',
      'notOffered',
    ]);
    const offered = blueprintShowView(blueprintSchema.parse({ ...webSource(), takesMinutes: 4 }));
    expect(offered).not.toHaveProperty('notOffered');
    expect(offered).toMatchObject({
      takesMinutes: 4,
      command: 'blueprint install',
      app: blueprintSlug(webSource().name),
    });
    expect(blueprintShowView(blueprintSchema.parse(webSource()))).not.toHaveProperty(
      'takesMinutes'
    );
  });

  it('stays small', () => {
    const blueprint = blueprintSchema.parse(webSource());
    expect(JSON.stringify(blueprintListRow(blueprint)).length).toBeLessThan(200);
    expect(JSON.stringify(blueprintShowView(blueprint)).length).toBeLessThan(1600);
  });
});

it('makes the directory name from the name people say', () => {
  expect(blueprintSlug('Uptime Kuma')).toBe('uptime-kuma');
  expect(blueprintSlug('WordPress')).toBe('wordpress');
});

describe('the list for a chat', () => {
  const web = blueprintSchema.parse(webSource());
  const mail = blueprintSchema.parse(mailSource());

  it('leaves out an app that is not offered', () => {
    const closed = blueprintSchema.parse({ ...mailSource(), notOffered: 'It is being tested.' });
    expect(blueprintList([web, mail]).map((row) => row.name)).toEqual([web.name, mail.name]);
    expect(blueprintList([web, closed]).map((row) => row.name)).toEqual([web.name]);
  });

  it('finds an app by its name, its directory name and the words people say', () => {
    const slug = blueprintSlug(mail.name);
    expect(slug).toContain('-');
    const loud = ` ${mail.name.toUpperCase()} `;
    for (const word of [mail.name, slug, slug.replaceAll('-', ''), loud]) {
      expect(findBlueprint([web, mail], word)).toBe(mail);
    }
    for (const word of mail.saidAs) expect(findBlueprint([web, mail], word)).toBe(mail);
  });

  it('finds nothing for a word that no app or that two apps have', () => {
    const twin = blueprintSchema.parse({ ...webSource(), name: 'Twin', saidAs: mail.saidAs });
    expect(findBlueprint([web, mail], 'something else')).toBeUndefined();
    expect(findBlueprint([web, mail], '')).toBeUndefined();
    expect(findBlueprint([twin, mail], mail.saidAs[0])).toBeUndefined();
    expect(findBlueprint([twin, mail], mail.name)).toBe(mail);
    const near = blueprintSchema.parse({ ...webSource(), name: mail.name.replaceAll(' ', '') });
    expect(findBlueprint([near, mail], mail.name)).toBeUndefined();
  });
});

describe('a question that sounds like a secret', () => {
  const asked = (ask: object) =>
    refusals({ ...webSource(), asks: [...webSource().asks, { label: 'One', ...ask }] });

  it.each([
    { id: 'api_key' },
    { id: 'admin_password' },
    { id: 'token_count' },
    { id: 'code', label: 'Which password does the mailbox have?' },
    { id: 'code', label: 'The access token of the provider' },
    { id: 'code', label: 'Paste the API-key of the provider' },
  ])('%j is refused unless it is marked secret', (ask) => {
    expect(asked(ask)).toEqual([
      `The question "${ask.id}" asks for a password, a token or a key and is not marked secret.`,
    ]);
    expect(asked({ ...ask, secret: true })).toEqual([]);
  });

  it.each([
    { id: 'headline', label: 'What is the title of the site?' },
    { id: 'keyboard', label: 'Which keyboard is used?' },
  ])('$id is an ordinary question', (ask) => {
    expect(asked(ask)).toEqual([]);
  });
});
