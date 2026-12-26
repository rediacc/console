import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type DigestStep, keyedStepDigest } from '../../advisory/step-digest.js';
import { contractSlotReadable } from '../../advisory/step-display.js';
import { getCommand } from '../../cli-contract/index.js';
import { MASKED } from '../../cli-contract/mask.js';
import { AiEventSchema } from '../../cli-contract/wire.js';
import {
  AI_FORM_SECRET_EMPTY,
  AI_FORM_SECRET_PROVIDED,
  AiFormAnswerRecordSchema,
  AiFormSubmitSchema,
  type AskFormInput,
  AskFormInputSchema,
  askFormInputSchemaFor,
  formAnswerRecord,
  formInputProblems,
  formLayoutOf,
  formStepDigest,
  formToolResult,
} from '../form.js';
import { AiMessageBodySchema, foldReplyStep } from '../seal.js';

const entryOf = (pathKey: string) => getCommand(pathKey);
const SENTINEL = 'S3NTINEL';

function input(commands: AskFormInput['commands'], links?: AskFormInput['links']): AskFormInput {
  return AskFormInputSchema.parse({ title: 'Set up', commands, ...(links ? { links } : {}) });
}

describe('ask_form input', () => {
  it('names the field that an underscore name means, and only then', () => {
    const problems = (field: string) =>
      formInputProblems(
        input([{ pathKey: 'machine setup', values: { [field]: '/mnt/data' } }]),
        entryOf
      );
    expect(problems('datastore_path')).toEqual([
      'command 1 (machine setup) has no field datastore_path; its name is datastore-path',
    ]);
    expect(problems('disk_path')[0]).toMatch(
      /^command 1 \(machine setup\) has no field disk_path; its fields: name, datastore-path/
    );
  });

  it('says that commands count from 0, before a link is written and when one counts from 1', () => {
    expect(JSON.stringify(z.toJSONSchema(AskFormInputSchema, { io: 'input' }))).toContain(
      'counted from 0'
    );
    const from1 = AskFormInputSchema.safeParse({
      title: 'Add and set up web-4',
      commands: [{ pathKey: 'machine add' }, { pathKey: 'machine setup' }],
      links: [
        [
          { command: 1, field: 'name' },
          { command: 2, field: 'name' },
        ],
      ],
    });
    expect(from1.error?.issues.map((issue) => issue.message)).toEqual([
      'link 1 has "command": 2, but commands count from 0, so the last one here is 1',
    ]);
  });

  it('refuses a prefill on a contract-sensitive field as a schema issue', () => {
    const raw = {
      title: 'Infra',
      commands: [
        { pathKey: 'machine infra set', values: { machine: 'web1', 'cf-dns-token': SENTINEL } },
      ],
    };
    // The shape alone admits it: only the contract knows the field is secret.
    expect(AskFormInputSchema.safeParse(raw).success).toBe(true);
    const parsed = askFormInputSchemaFor(entryOf).safeParse(raw);
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain('secret field cf-dns-token');
    // An empty secret field is no prefill.
    const empty = { ...raw, commands: [{ ...raw.commands[0], values: { 'cf-dns-token': '' } }] };
    expect(askFormInputSchemaFor(entryOf).safeParse(empty).success).toBe(true);
  });

  it('refuses an unknown command, a command the executor cannot run and an undeclared field', () => {
    const problems = formInputProblems(
      input([
        { pathKey: 'machine nosuch' },
        { pathKey: 'repo secret set' },
        { pathKey: 'machine add', values: { name: 'web1', colour: 'red', port: true } },
      ]),
      entryOf
    );
    expect(problems.some((p) => p.includes('machine nosuch) is not a command of the CLI'))).toBe(
      true
    );
    expect(
      problems.some((p) => p.includes('repo secret set) cannot run through the executor'))
    ).toBe(true);
    expect(problems.some((p) => p.includes('has no field colour'))).toBe(true);
    expect(problems.some((p) => p.includes('field port takes one value'))).toBe(true);
  });

  it('admits a form whose mandatory fields are empty', () => {
    expect(formInputProblems(input([{ pathKey: 'machine add' }]), entryOf)).toEqual([]);
  });

  it('refuses a link to a missing command, a secret field, or two different prefills', () => {
    expect(
      AskFormInputSchema.safeParse({
        title: 't',
        commands: [{ pathKey: 'machine add' }],
        links: [
          [
            { command: 0, field: 'name' },
            { command: 1, field: 'name' },
          ],
        ],
      }).success
    ).toBe(false);
    const problems = formInputProblems(
      input(
        [
          { pathKey: 'machine add', values: { name: 'a' } },
          { pathKey: 'machine setup', values: { name: 'b' } },
          { pathKey: 'machine infra set' },
        ],
        [
          [
            { command: 0, field: 'name' },
            { command: 1, field: 'name' },
          ],
          [
            { command: 2, field: 'cf-dns-token' },
            { command: 0, field: 'user' },
          ],
        ]
      ),
      entryOf
    );
    expect(problems).toContain('link 1 joins fields prefilled differently');
    expect(problems.some((p) => p.includes('link 2 names the secret field cf-dns-token'))).toBe(
      true
    );
  });
  it('refuses link groups that chain two different prefills through a merged bucket', () => {
    const chained = (last: string) =>
      formInputProblems(
        input(
          [
            { pathKey: 'machine setup', values: { name: 'a' } },
            { pathKey: 'machine setup' },
            { pathKey: 'machine infra set' },
            { pathKey: 'machine infra set', values: { machine: last } },
          ],
          [
            [
              { command: 0, field: 'name' },
              { command: 1, field: 'name' },
            ],
            [
              { command: 2, field: 'machine' },
              { command: 3, field: 'machine' },
            ],
          ]
        ),
        entryOf
      );
    // Command 1's name and command 2's machine share the empty-prefill machine bucket.
    expect(chained('b').some((p) => p.includes('prefilled differently'))).toBe(true);
    // CONTROL: the same chain with equal prefills is admitted.
    expect(chained('a')).toEqual([]);
  });
});

describe('formLayoutOf', () => {
  it('merges two machine targets with equal prefills and keeps a different one apart', () => {
    const form = input([
      { pathKey: 'machine setup', values: { name: 'web1' } },
      { pathKey: 'machine infra set', values: { machine: 'web1' } },
      { pathKey: 'repo up', values: { machine: 'web2', ref: 'mail' } },
    ]);
    expect(formInputProblems(form, entryOf)).toEqual([]);
    const layout = formLayoutOf(form, entryOf);
    expect(layout.shared).toEqual([
      {
        kind: 'machine',
        members: [
          { command: 0, field: 'name' },
          { command: 1, field: 'machine' },
        ],
        value: 'web1',
      },
    ]);
    expect(layout.sections.map((s) => s.command)).toEqual([0, 1, 2]);
    expect(layout.sections[0].fields).not.toContain('name');
    expect(layout.sections[1].fields).not.toContain('machine');
    // The secret stays in its own section, never in the Shared block.
    expect(layout.sections[1].fields).toContain('cf-dns-token');
    // The different machine stays in its section.
    expect(layout.sections[2].fields).toContain('machine');
  });

  it('merges two empty machine targets', () => {
    const layout = formLayoutOf(
      input([{ pathKey: 'machine setup' }, { pathKey: 'machine infra set' }]),
      entryOf
    );
    expect(layout.shared).toEqual([
      {
        kind: 'machine',
        members: [
          { command: 0, field: 'name' },
          { command: 1, field: 'machine' },
        ],
      },
    ]);
  });

  it('merges machine add <name> with machine setup <name> through a link', () => {
    const form = input(
      [
        { pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } },
        { pathKey: 'machine setup' },
      ],
      [
        [
          { command: 0, field: 'name' },
          { command: 1, field: 'name' },
        ],
      ]
    );
    expect(formInputProblems(form, entryOf)).toEqual([]);
    const layout = formLayoutOf(form, entryOf);
    expect(layout.shared).toEqual([
      {
        kind: 'machine',
        members: [
          { command: 0, field: 'name' },
          { command: 1, field: 'name' },
        ],
        value: 'web1',
      },
    ]);
    // `ask-password` and `password-env` work in the caller's own terminal only.
    expect(layout.sections[0].fields).toEqual(['ip', 'user', 'port', 'password', 'host-key']);
    expect(layout.sections[1].fields).not.toContain('name');
  });

  it('a form event carries the input and its layout', () => {
    const form = input([{ pathKey: 'machine add', values: { name: 'web1' } }]);
    const event = {
      type: 'form',
      toolCallId: 'call-1',
      formToken: 'tok',
      form,
      layout: formLayoutOf(form, entryOf),
    };
    expect(AiEventSchema.parse(event)).toEqual(event);
  });
});

/** The config step key a form command digest is keyed under (AP17). */
const KEY = { key: new Uint8Array(32).fill(6), configId: 'cfg-form', configKeyVersion: 1 };
const stepDigest = (step: DigestStep) =>
  keyedStepDigest(step, KEY, contractSlotReadable(getCommand(step.pathKey)));

describe('the masked digest', () => {
  it('never covers a secret value', async () => {
    const entry = entryOf('machine infra set');
    const typed = {
      pathKey: 'machine infra set',
      params: { 'cf-dns-token': SENTINEL, 'base-domain': 'example.com' },
      positionals: { machine: 'web1' },
    };
    const masked = { ...typed, params: { ...typed.params, 'cf-dns-token': MASKED } };
    const digest = await formStepDigest(entry, typed, KEY);
    expect(digest).toBe(await stepDigest(masked));
    expect(digest).not.toBe(await stepDigest(typed));
    expect(await formStepDigest(entry, masked, KEY)).toBe(digest);
    const otherKey = { ...KEY, key: new Uint8Array(32).fill(7) };
    expect(await formStepDigest(entry, masked, otherKey)).not.toBe(digest);
  });
});

describe('the answer record and the tool result', () => {
  const asked = {
    toolCallId: 'call-1',
    form: input([
      { pathKey: 'machine infra set', values: { machine: 'web1' } },
      { pathKey: 'machine setup', values: { name: 'web1' } },
    ]),
  };

  it('keeps a typed secret only as provided, and names the edited fields', () => {
    const body = AiFormSubmitSchema.parse({
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      formToken: 'tok',
      commands: [
        {
          pathKey: 'machine infra set',
          // A page that leaks the value into params still never reaches the record.
          params: { 'cf-dns-token': SENTINEL, 'base-domain': 'example.com' },
          positionals: { machine: 'web1' },
        },
        { pathKey: 'machine setup', params: {}, positionals: { name: 'web1' }, skipped: true },
      ],
      secrets: [{ command: 0, field: 'cf-dns-token', value: SENTINEL }],
    });
    const record = formAnswerRecord(asked, body, entryOf);
    expect(JSON.stringify(record)).not.toContain(SENTINEL);
    expect(record.commands[0].secrets).toEqual({ 'cf-dns-token': AI_FORM_SECRET_PROVIDED });
    expect(record.commands[0].edited.sort()).toEqual(['base-domain', 'cf-dns-token']);
    expect(record.commands[1]).toMatchObject({ edited: [], skipped: true });

    const result = formToolResult(record, [{ outcome: 'ok', output: { done: true } }]);
    expect(JSON.stringify(result)).not.toContain(SENTINEL);
    expect(result.commands[0]).toMatchObject({
      outcome: 'ok',
      values: { 'cf-dns-token': 'provided', 'base-domain': 'example.com', machine: 'web1' },
    });
    expect(result.commands[1]).toMatchObject({ outcome: 'not_run', why: 'skipped by the user' });

    // The sealed user message carries the record; the reply carries the asked form.
    expect(
      AiMessageBodySchema.safeParse({ role: 'user', text: 'Submitted', formAnswer: record }).success
    ).toBe(true);
    expect(
      AiMessageBodySchema.safeParse({
        role: 'assistant',
        text: '',
        form: { ...asked, layout: formLayoutOf(asked.form, entryOf) },
      }).success
    ).toBe(true);
    expect(
      AiMessageBodySchema.safeParse({ role: 'assistant', text: '', formAnswer: record }).success
    ).toBe(false);
  });

  it('reports an empty secret as empty', () => {
    const record = formAnswerRecord(
      asked,
      {
        commands: [
          { pathKey: 'machine infra set', params: {}, positionals: { machine: 'web1' } },
          { pathKey: 'machine setup', params: {}, positionals: { name: 'web1' } },
        ],
      },
      entryOf
    );
    expect(record.commands[0].secrets).toEqual({ 'cf-dns-token': AI_FORM_SECRET_EMPTY });
    expect(record.commands[0].edited).toEqual([]);
  });

  it('a cancel keeps the reason and runs nothing', () => {
    const record = formAnswerRecord(
      asked,
      { cancelled: true, reason: ' use the other machine ', commands: [] },
      entryOf
    );
    expect(record).toEqual({
      toolCallId: 'call-1',
      status: 'cancelled',
      reason: 'use the other machine',
      commands: [],
    });
    expect(formToolResult(record)).toEqual({
      status: 'cancelled',
      reason: 'use the other machine',
      commands: [],
    });
    expect(
      AiFormSubmitSchema.safeParse({
        conversationId: 'c',
        toolCallId: 't',
        formToken: 'x',
        cancelled: true,
        commands: [],
        secrets: [{ command: 0, field: 'cf-dns-token', value: SENTINEL }],
      }).success
    ).toBe(false);
    expect(AiFormAnswerRecordSchema.safeParse({ ...record, status: 'submitted' }).success).toBe(
      false
    );
  });

  it('a reply step never keeps the ask_form call', () => {
    const steps = foldReplyStep([], {
      type: 'tool_call',
      toolCallId: 'call-1',
      name: 'ask_form',
      input: asked.form,
    });
    expect(steps).toEqual([]);
  });
});
