import { describe, expect, it } from 'vitest';
import { JOB_PLANS } from '../plans.js';
import {
  dueSteps,
  listStepNames,
  pendingStepNames,
  planStep,
  resolveStepHandler,
  stepIsDue,
  toSpoolSteps,
  toTicketSteps,
  triggerOf,
} from '../steps.js';

describe('step registry', () => {
  it('registers the existing client-side steps by name', () => {
    expect(listStepNames()).toEqual(
      expect.arrayContaining([
        'postRepoUpTasks',
        'reconcileBackupSchedules',
        'recordPushBase',
        'recordBackupRun',
        'recordBackupRunFailed',
        'moveArrived',
        'moveComplete',
        'rollbackCreate',
        'rollbackFork',
        'rollbackRestoreRegistration',
        'identityRefresh',
        'reportPushStats',
        'reportRestoreStats',
        'reportVerifyVerdict',
        'reportRestorePath',
      ])
    );
  });

  it('refuses an unknown step', () => {
    expect(() => planStep('noSuchStep')).toThrow(/Unknown step/);
  });

  it('keeps only declared scalar params and refuses a secret-looking key', () => {
    const step = planStep('postRepoUpTasks', {
      repo: 'web',
      machine: 'm1',
      extra: 'x',
      nested: {},
    });
    expect(step.params).toEqual({ repo: 'web', machine: 'm1' });
    expect(() => planStep('postRepoUpTasks', { repo: 'web', vault: '{"k":1}' })).toThrow(/secrets/);
    expect(() => planStep('postRepoUpTasks', { sshPrivateKey: 'x' })).toThrow(/secrets/);
  });

  it('writes the spool form renet parses, and the trigger is the registry one', () => {
    const steps = [
      planStep('moveArrived', { repo: 'web', target: 'm2' }),
      planStep('reportPushStats', { repo: 'web', target: 'm2', format: 'json' }),
    ];
    expect(toSpoolSteps(steps)).toEqual([
      {
        name: 'moveArrived',
        on: 'marker:cutover_complete',
        params: { repo: 'web', target: 'm2' },
      },
      {
        name: 'reportPushStats',
        on: 'success',
        params: { repo: 'web', target: 'm2', format: 'json' },
        needs_output: true,
      },
    ]);
    // The ticket mirror only knows success|failure; the registry restores the marker trigger.
    const mirrored = toTicketSteps(steps);
    expect(mirrored[0].on).toBe('success');
    expect(triggerOf(mirrored[0])).toBe('marker:cutover_complete');
  });
});

describe('stepIsDue', () => {
  it('a success step is due only on succeeded', () => {
    expect(stepIsDue('success', 'succeeded', undefined)).toBe(true);
    for (const state of ['failed', 'cancelled', 'running', 'unknown'] as const) {
      expect(stepIsDue('success', state, undefined)).toBe(false);
    }
  });

  it('a failure step is due only on failed or cancelled', () => {
    expect(stepIsDue('failure', 'failed', undefined)).toBe(true);
    expect(stepIsDue('failure', 'cancelled', undefined)).toBe(true);
    expect(stepIsDue('failure', 'succeeded', undefined)).toBe(false);
    expect(stepIsDue('failure', 'running', undefined)).toBe(false);
  });

  it('a marker step is due once its marker is seen, in any state', () => {
    expect(stepIsDue('marker:cutover_complete', 'running', ['cutover_complete'])).toBe(true);
    expect(stepIsDue('marker:cutover_complete', 'failed', ['cutover_complete'])).toBe(true);
    expect(stepIsDue('marker:cutover_complete', 'running', ['push'])).toBe(false);
    expect(stepIsDue('marker:cutover_complete', 'failed', ['push'])).toBe(false);
    // No stream seen: success implies the source job passed its last marker.
    expect(stepIsDue('marker:cutover_complete', 'succeeded', undefined)).toBe(true);
    expect(stepIsDue('marker:cutover_complete', 'failed', undefined)).toBe(false);
  });
});

describe('pending steps', () => {
  const steps = toTicketSteps([
    planStep('postRepoUpTasks', { repo: 'web', machine: 'm1' }),
    planStep('rollbackCreate', { repo: 'web' }),
  ]);

  it('a running ticket owes nothing yet', () => {
    expect(pendingStepNames({ steps, stepsDone: [], state: 'running' })).toEqual([]);
  });

  it('a finished ticket owes the steps of its outcome that are not done', () => {
    expect(pendingStepNames({ steps, stepsDone: [], state: 'succeeded' })).toEqual([
      'postRepoUpTasks',
    ]);
    expect(pendingStepNames({ steps, stepsDone: [], state: 'failed' })).toEqual(['rollbackCreate']);
    expect(pendingStepNames({ steps, stepsDone: ['postRepoUpTasks'], state: 'succeeded' })).toEqual(
      []
    );
  });

  it('dueSteps uses the markers it is given', () => {
    const migrate = toTicketSteps([planStep('moveArrived', { repo: 'web', target: 'm2' })]);
    expect(
      dueSteps({ steps: migrate, stepsDone: [] }, 'running', ['cutover_complete'])
    ).toHaveLength(1);
    expect(dueSteps({ steps: migrate, stepsDone: [] }, 'running', [])).toHaveLength(0);
  });

  it('the repo create plan names identityRefresh, and the step accepts the size it licenses', () => {
    // The plan table and the step's declared params only: the producer that fills these params for a --background create arrives with PLAN-detached-jobs J16, whose Accept carries that test.
    expect(JOB_PLANS['repo create'].steps).toContain('identityRefresh');
    const step = planStep('identityRefresh', {
      function: 'repository_create',
      repository: 'web',
      size: '2G',
    });
    expect(step.params).toMatchObject({ repository: 'web', size: '2G' });
  });
});

describe('the steps of a move by an older rdc', () => {
  // Its source was deleted at the end, so nobody can say what either machine has by now.
  it.each(['migratePlacement', 'migrateComplete'])('%s does nothing', async (name) => {
    const handler = await resolveStepHandler(name);
    const { params } = planStep(name, { repo: 'web', ref: 'web', source: 'm1', target: 'm2' });
    await expect(handler({ params } as Parameters<typeof handler>[0])).rejects.toThrow('older rdc');
  });
});

describe('migrateJobSteps', () => {
  const member = { guid: 'g', name: 'web', from: 'm1', to: 'm2', datastore: '/data' };
  const move = { name: 'web', from: 'm1', to: 'm2', keepSource: true, members: [member] };

  it('gives every step the app by its GUID, and both machines', async () => {
    const { migrateJobSteps } = await import('../../../commands/repo-migrate.js');
    const steps = migrateJobSteps({ move, member, options: { to: 'm2' } }, { alone: true });
    expect(steps.map((s) => s.name)).toEqual([
      'moveArrived',
      'reportMigrateResult',
      'reportTransfer',
      'moveComplete',
    ]);
    const app = { repo: 'web', ref: 'web', guid: 'g', source: 'm1', target: 'm2' };
    expect(steps[0].params).toEqual({ ...app, datastore: '/data' });
    expect(steps[3].params).toMatchObject({ ...app, alone: true, keepSource: true });
  });
});

it('the target of a move is started when the job is over, not when its marker is seen', () => {
  const names = ['moveArrived', 'moveComplete'];
  const steps = names.map((name) => ({ name, on: 'success' as const, params: {} }));
  const due = (state: 'running' | 'succeeded', markers: string[]) =>
    dueSteps({ steps, stepsDone: [] }, state, markers).map((step) => step.name);
  expect(due('running', ['cutover_complete'])).toEqual([names[0]]);
  expect(due('succeeded', ['cutover_complete'])).toEqual(names);
});
