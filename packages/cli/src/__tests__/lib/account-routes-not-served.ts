/**
 * The account calls of rdc that the executor route table does not list, each with the reason and the commands that make it.
 *
 * console-account-routes.test.ts reads this list. It finds the calls and their commands in the sources by itself and fails when a call stands neither in the table nor here, when an entry names a call or a command that is gone, and when a command named here is offered in the web console.
 *
 * `never` names a place an offered command seems to reach and a served command does not: the call graph follows every branch, and a guard decides it at run time. Run-time tests prove the guards: services/serve/__tests__/console-account-dispatch.test.ts, for the transport services/account/__tests__/account-client-executor-route.test.ts, and for the telemetry login services/telemetry/__tests__/otlp-credentials.test.ts.
 */
export interface NotServed {
  reason: string;
  /** `METHOD path` as the scan prints it: dynamic parts are `{}`, and `*` is a method the source does not write as a literal. */
  calls: readonly string[];
  /** The commands that make one of these calls. None of them may be offered in the console. */
  commands: readonly string[];
  never?: readonly Never[];
}

export interface Never {
  /** A unit of the call graph: a served command never runs it. */
  unit: string;
  /** Only this call of the unit is never made; the rest of it is. */
  call?: string;
  because: string;
}

export const NOT_SERVED: readonly NotServed[] = [
  {
    reason:
      'The transport itself: a call outside a dispatch travels sealed, and a dispatch takes the route table instead.',
    calls: ['POST tunnel'],
    commands: [],
    never: [
      {
        unit: 'services/account/account-client.ts#accountServerFetchOnce',
        because: 'accountServerFetch sends every call of a dispatch through executorRouteFetch.',
      },
    ],
  },
  {
    reason:
      'The config store. A served command works on the config that was opened with its request, and the executor saves the change (services/serve/config-writeback.ts).',
    calls: [
      '* configs',
      '* configs/{}',
      'PUT configs/{}',
      '* configs/{}/policy',
      '* configs/{}/versions',
      '* configs/{}/versions/{}',
      'POST configs/session',
      'POST configs/device-token/refresh',
    ],
    commands: ['serve'],
    never: [
      {
        unit: 'adapters/remote-config-adapter.ts#RemoteConfigAdapter',
        because: 'configService answers from the request inside a dispatch, so no adapter is made.',
      },
    ],
  },
  {
    reason: 'A pass belongs to the device of a member, and the executor is no such device.',
    calls: ['PUT configs/ssh/cli/pass-key', 'GET configs/ssh/cli/pass'],
    commands: [],
    never: [
      {
        unit: 'services/account/ssh-pass.ts#accountPassServer',
        because: 'resolveMemberPass answers with no pass inside a dispatch.',
      },
    ],
  },
  {
    reason:
      'The person at a terminal is asked for the passkey of a run that goes to an executor, which redeems it there and asks nobody.',
    calls: ['POST action-requests/relayed', 'GET action-requests/{}'],
    commands: [],
    never: [
      {
        unit: 'utils/relayed-ask.ts#askPersonForRun',
        because: 'It ends at once inside a dispatch.',
      },
    ],
  },
  {
    reason:
      'Ctrl-C takes back what a person was asked. The signal never reaches a command that an executor runs.',
    calls: ['POST action-requests/{}/withdraw'],
    commands: [],
    never: [
      {
        unit: 'services/approval/action-request-client.ts#withdraw',
        because:
          'Only Ctrl-C calls it, and withdrawnOnInterrupt listens for none inside a dispatch.',
      },
    ],
  },
  {
    reason: 'What a computer without a login does: it signs in, or takes a free licence.',
    calls: [
      'POST device-codes',
      'GET device-codes/{}',
      'POST licenses/free',
      'POST feedback/query',
    ],
    commands: ['vault enable', 'vault rotate-key'],
    never: [
      {
        unit: 'services/account/subscription-device-auth.ts#authorizeSubscriptionViaDeviceCode',
        because: 'The executor always holds a token, so no licence path asks for a login.',
      },
      {
        unit: 'services/account/free-license.ts#issueFreeRepoLicense',
        because: 'The executor always holds a token, so the account issues the licence.',
      },
      {
        unit: 'services/feedback/list.ts#fetchFreeReports',
        because: 'The executor always holds a token, so no licence stands in for it.',
      },
    ],
  },
  {
    reason:
      "The executor's own calls. It sends them as plain requests, and workers/proxy/src/egress.ts admits each by name.",
    calls: [
      'GET telemetry/login',
      'POST proxy/introspect',
      'POST licenses/audit-events',
      'POST action-requests/grant',
      'POST agent-grant-intents',
      'POST configs/agent-session',
      'POST configs/executor-grant',
      'POST configs/executor-token',
      'POST console/ai/messages',
      'POST console/ai/usage',
      '* console/runs/events',
      'GET portal/executor-slices/{}/configs',
      'GET portal/executor-slices/{}/sealed',
      'GET portal/unattended/machine-keys/{}/sealed',
      'POST portal/unattended/windows/{}/heartbeat',
      '* portal/unattended/windows/{}/held',
    ],
    commands: ['serve'],
    never: [
      {
        unit: 'services/telemetry/container-telemetry.ts#initContainerTelemetry',
        because: 'It runs once, when the executor starts.',
      },
      {
        unit: 'services/account/license.ts#resolveLoginOrgId',
        because: 'Only a computer that sends its command to an executor asks for it.',
      },
      {
        unit: 'services/core/audit.ts#AuditService.send',
        because: 'Nothing is queued inside a dispatch: the executor records the command itself.',
      },
    ],
  },
  {
    reason: 'The telemetry login of a computer. The executor asks for its own when it starts.',
    calls: ['GET telemetry/device'],
    commands: [],
    never: [
      {
        unit: 'services/telemetry/otlp-credentials.ts#load',
        because: 'The answer of the start is kept for the life of the executor.',
      },
      {
        unit: 'services/telemetry/otlp-credentials.ts#tunnelledLogin',
        because: 'The answer of the start is kept for the life of the executor.',
      },
    ],
  },
  {
    reason:
      'Forensics and incidents beyond the reads of a ticket. They need a person who has just confirmed who they are, which the portal asks for.',
    calls: [
      '* console/incidents',
      'POST console/incidents',
      'POST console/incidents/{}/close',
      'POST console/incidents/{}/reports',
      'POST console/incidents/{}/steps',
      '* console/incidents/{}/regimes',
      '* console/incidents/{}/reports/{}/json',
      '* console/incidents/{}/reports/{}/pdf',
      '* console/incidents/{}/reports/{}/stix',
      '* console/incidents/{}/reports/{}/pdf-base64',
      'POST console/forensics/investigations',
      '* console/forensics/investigations/{}/aggregates',
      '* console/forensics/investigations/{}/raw',
      '* console/forensics/investigations/{}/raw/file',
      'GET reports/keys',
      'GET reports/verify/{}',
    ],
    commands: ['forensics verify', 'incident close', 'incident declare', 'incident export'],
    never: [
      {
        unit: 'services/forensics/client.ts#ForensicsClient.listIncidents',
        call: '* console/incidents',
        because: 'A dispatch reads the incidents of its ticket, or is refused without one.',
      },
      {
        unit: 'services/forensics/client.ts#ForensicsClient.incidentRegimes',
        call: '* console/incidents/{}/regimes',
        because: 'A dispatch leaves the regimes out.',
      },
      {
        unit: 'services/forensics/client.ts#ForensicsClient.openInvestigation',
        call: 'POST console/forensics/investigations',
        because: 'A dispatch reads under its ticket, or is refused without one.',
      },
    ],
  },
  {
    reason: 'Signing in and out, and the token of a computer.',
    calls: [
      '* {}',
      'GET .well-known/server-info',
      'GET portal/me{}',
      'GET portal/org/list',
      'POST auth/logout/cli',
      'POST proxy/cli-token',
      'GET licenses/status',
    ],
    commands: [
      'auth login',
      'auth logout',
      'auth register',
      'auth token',
      'config init',
      'plan machines extra',
      'plan machines list',
      'plan machines remove',
      'plan machines undo',
      'preview use',
      'server install',
      'server status',
      'version',
    ],
    never: [
      {
        unit: 'services/account/delete-approval.ts#accountAsksForDeletes',
        because:
          'A dispatch is judged by the executor, so enforceTap has no judgement and returns before it asks.',
      },
    ],
  },
  {
    reason: 'Setting up the config store of an organization from a computer.',
    calls: [
      'GET configs/enable-requirements',
      'POST configs/machine-enroll',
      'POST device-codes/{}/claim',
      'DELETE device-codes/{}',
    ],
    commands: ['vault enable', 'vault rotate-key'],
  },
  {
    reason: "A company's own account server, installed from the computer of its operator.",
    calls: ['* auth/login', '* auth/register', '* onprem/cert-status', 'POST delegation/issue'],
    commands: [
      'server backup',
      'server bundle',
      'server cert apply',
      'server cert mint',
      'server install',
      'server status',
      'server upgrade',
    ],
  },
  {
    reason:
      'Deletes backups, or decides how long a deleted one can come back. The console has these on its own pages.',
    calls: [
      'DELETE backups/retention',
      'PUT backups/retention',
      'DELETE backups/snapshots/{}',
      'POST backups/lineages/{}/purge/cancel',
      'PUT backups/immutability',
    ],
    commands: [
      'backup immutability set',
      'backup purge',
      'backup retention clear',
      'backup retention set',
      'backup snapshots delete',
    ],
    never: [
      {
        unit: 'services/backup/backup-retention.ts#sendRule',
        because:
          'commands/backup-strategy-guard.ts refuses a served request that would write a rule about old backups.',
      },
    ],
  },
  {
    reason: 'Copies an image between a machine and the disk of a computer.',
    calls: [
      '* backups',
      'POST backups/restore-session',
      'GET licenses/machines/{}/new-work?repository,restore',
    ],
    commands: ['backup download', 'backup upload'],
  },
  {
    reason: 'The plan and the notices of an account. The console has these on its own pages.',
    calls: ['GET notices', 'POST notices/{}/read', 'GET redeem/preview', 'POST redeem/token'],
    commands: ['notices', 'plan redeem'],
  },
];
