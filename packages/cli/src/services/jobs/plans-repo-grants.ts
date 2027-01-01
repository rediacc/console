/** Job plans of what an app is granted: a GPU, and work with more rights (see plans.ts). */

import type { JobPlan } from './plans-types.js';

export const REPO_GRANT_JOB_PLANS: Readonly<Record<string, JobPlan>> = {
  'repo gpu grant': {
    form: 'precondition',
    fn: 'repository_gpu_grant',
    lock: 'repo-exclusive',
    timeout: '10m',
    box: 'J16',
    steps: ['mirrorGpuGrants'],
  },
  'repo gpu revoke': {
    form: 'precondition',
    fn: 'repository_gpu_revoke',
    lock: 'repo-exclusive',
    timeout: '10m',
    box: 'J16',
    steps: ['mirrorGpuGrants'],
  },
  'repo privilege grant': {
    form: 'precondition',
    fn: 'repository_permission_grant',
    lock: 'repo-exclusive',
    timeout: '10m',
    box: 'J16',
    steps: ['mirrorLifecycleGrants'],
  },
  'repo privilege revoke': {
    form: 'precondition',
    fn: 'repository_permission_revoke',
    lock: 'repo-exclusive',
    timeout: '10m',
    box: 'J16',
    steps: ['mirrorLifecycleGrants'],
  },
  'repo privilege show': {
    form: 'single',
    fn: 'repository_permission_show',
    lock: 'read',
    timeout: '10m',
    box: 'J16',
    steps: ['renderPermissionShow'],
  },
};
