/**
 * What a person submitted in a form is what they said (operator report 2026-12-28): a machine whose name stands in the form
 * they sent is named, for its own commands and for the rest of the conversation where they typed it themselves. Driven
 * through the real chat, submit and resume routes with a scripted model.
 */

import { AI_ASK_FORM_TOOL as ASK_FORM } from '@rediacc/shared/ai/form';
import { describe, expect, it } from 'vitest';
import { type Command, calls, conversation, form, formOf, says } from './form-conversation.js';

const NOT_NAMED = /has not named|AI_TARGET_NOT_NAMED/;

describe('a target in a form that a person sent', () => {
  it('is named when they typed it there, for a new machine that no config holds', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine add' })),
      says('Done.'),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    const typed = { name: 'linode-interim', ip: '10.9.9.9', user: 'root' };
    const { answer, events } = await talk.send(card, [typed]);
    expect(answer).toContain('"approved"');
    expect(events.some(({ type }) => type === 'question')).toBe(false);
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
  });

  it('is named when they typed it there, for a machine that the config holds', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine setup' })),
      says('Done.'),
      calls('c2', 'machine_setup', { name: 'prod' }),
      says('Asked.'),
    ]);
    const card = formOf(await talk.say('set up a server'));
    // `machine setup` asks for the passkey, so the account names it for the one command of the form.
    const { answer, events } = await talk.send(card, [{ name: 'prod' }], undefined, ['passkey']);
    expect(answer).toContain('"approved"');
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
    // They said it, so it holds for what comes after the form too.
    const later = await talk.say('and once more');
    expect(JSON.stringify(later)).not.toMatch(NOT_NAMED);
  });

  it('is named for that form alone when the assistant wrote it and nobody changed it', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine setup', values: { name: 'prod' } })),
      says('Done.'),
      calls('c2', 'machine_setup', { name: 'prod' }),
      says('Asked.'),
    ]);
    const card = formOf(await talk.say('set up a server'));
    const { answer, events } = await talk.send(card, [{}], undefined, ['passkey']);
    expect(answer).toContain('"approved"');
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
    const later = await talk.say('and once more');
    expect(JSON.stringify(later)).toMatch(NOT_NAMED);
  });
});

describe('a form of which nothing ran', () => {
  it('comes back with what the person typed, and no secret in it', async () => {
    const again = form({ pathKey: 'machine add' });
    const talk = conversation([
      calls('c1', ASK_FORM, again),
      says('It was refused.'),
      calls('c2', ASK_FORM, again),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    // A login with a password takes the passkey, so without one the command is refused before anything runs.
    const typed = { name: 'linode-interim', ip: '10.9.9.9', user: 'admin' };
    const password = `pw-${'x'.repeat(12)}-typed`;
    const { answer } = await talk.send(card, [typed], password);
    expect(answer).toContain('"refused"');
    const events = await talk.say('try again');
    const second = formOf(events) as { form: { commands: Command[] } };
    expect(second.form.commands[0].values).toEqual(typed);
    // The password stays with the person: it is in no event, and the model never read it.
    expect(JSON.stringify(events) + talk.heardByModel()).not.toContain(password);
  });

  it('gives nothing to another command', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine add' })),
      says('It was refused.'),
      calls('c2', ASK_FORM, form({ pathKey: 'machine setup' })),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    await talk.send(card, [{ name: 'linode-interim', ip: '10.9.9.9', user: 'admin' }], 'pw-typed');
    const second = formOf(await talk.say('set one up')) as { form: { commands: Command[] } };
    expect(second.form.commands[0].values ?? {}).toEqual({});
  });
});

describe('a form of which the first command cannot run', () => {
  const ADD = { pathKey: 'machine add', values: { name: 'prod' } };
  const SCAN = { pathKey: 'machine scan-keys', values: { name: 'prod' } };

  it('tries nothing after it, and says of each command why it did not run', async () => {
    const asked = form(ADD, SCAN);
    const talk = conversation([calls('f1', ASK_FORM, asked), says('Two fields are empty.')]);
    const said = await talk.say('set up prod');
    const { events } = await talk.send(formOf(said), []);
    const results = events.filter(({ type }) => type === 'tool_result');
    expect(results.map(({ toolCallId }) => toolCallId)).toEqual(['f1_form0', 'f1_form1']);
    expect(JSON.stringify(results[0])).toContain('needs ip, user to run');
    expect(JSON.stringify(results[1])).toContain('machine add');
    expect(JSON.stringify(results[1])).toContain('before it did not run');
    const heard = talk.heardByModel();
    expect(heard).toContain('needs ip, user to run');
    expect(heard).not.toContain('There is no machine');
  });
});

describe('the note that nothing was verified', () => {
  const NOTE = 'unverified-facts';
  const SAID = 'The machine prod is not running yet.';
  const asked = form({ pathKey: 'machine add', values: { name: 'prod' } });

  it('does not stand under an answer to a form, which repeats what the form said', async () => {
    const talk = conversation([calls('f1', ASK_FORM, asked), says(SAID)]);
    const { events } = await talk.send(formOf(await talk.say('set up prod')), []);
    expect(JSON.stringify(events)).toContain(SAID);
    expect(JSON.stringify(events)).not.toContain(NOTE);
  });

  it('control: stands under the same words where no form and no command came before', async () => {
    const talk = conversation([says(SAID)]);
    expect(JSON.stringify(await talk.say('how is prod?'))).toContain(NOTE);
  });
});

it('ends a turn with the times of its stations, a model call each time it is made', async () => {
  const asked = form({ pathKey: 'machine add', values: { name: 'prod' } });
  const talk = conversation([calls('f1', ASK_FORM, asked), says('Good.')]);
  await talk.send(formOf(await talk.say('set up prod')), []);
  const { kind, stations } = talk.lastLine() as { kind: string; stations: [string, number][] };
  expect(kind).toBe('stations');
  expect(stations.map(([name]) => name)).toEqual([
    ...['received', 'opened', 'signed_in', 'config_read', 'session_ready', 'turn_begins'],
    ...['call_sent', 'call_answered', 'call_ended', 'model_done', 'stored'],
  ]);
  const times = stations.map(([, at]) => at);
  expect(times).toEqual([...times].sort((a, b) => a - b));
});
