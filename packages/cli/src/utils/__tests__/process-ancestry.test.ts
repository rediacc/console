import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RawChain } from '../ancestry-helper.js';

// Mock the helper bridge so the darwin/win32 paths are testable on any host.
const mockRunAncestryHelper = vi.hoisted(() =>
  vi.fn((_keys: readonly string[]): RawChain | null => null)
);

vi.mock('../ancestry-helper.js', () => ({
  runAncestryHelper: mockRunAncestryHelper,
}));

import {
  _resetAncestryCache,
  getParentPid,
  hasAgentEnvVar,
  isAgentByAncestry,
  isOverrideLegitimate,
  judgeOrigin,
  linuxKind,
  OVERRIDE_VAR_CLUSTER,
  OVERRIDE_VAR_GRAND,
  overrideOrigin,
  type ProcReader,
  readProcEnviron,
  walkAncestors,
  walkAncestorsLinux,
} from '../process-ancestry.js';

const isLinux = process.platform === 'linux';
const originalPlatform = process.platform;

function setPlatform(platform: string) {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

/** An answer of the helper, read to the top where the case names no other end; a process without a name of its own is a shell. */
const chain = (
  ancestors: { pid: number; name?: string; env: Record<string, string>; hidden?: boolean }[],
  end: RawChain['end'] = 'top',
  above = ''
): RawChain => ({
  ancestors: ancestors.map((a) => ({ name: 'zsh', hidden: false, ...a })),
  end,
  above,
});

beforeEach(() => {
  _resetAncestryCache();
  vi.clearAllMocks();
  mockRunAncestryHelper.mockReturnValue(null);
});

afterEach(() => {
  setPlatform(originalPlatform);
  _resetAncestryCache();
});

describe('readProcEnviron', () => {
  it.skipIf(!isLinux)('reads own process environment', () => {
    const env = readProcEnviron('self');
    expect(env).not.toBeNull();
    // PATH should always be set
    expect(env!.has('PATH')).toBe(true);
  });

  it.skipIf(!isLinux)('returns null for non-existent PID', () => {
    const env = readProcEnviron(999999999);
    expect(env).toBeNull();
  });

  it('returns null on non-Linux', () => {
    if (isLinux) return; // skip on Linux
    const env = readProcEnviron('self');
    expect(env).toBeNull();
  });
});

describe('getParentPid', () => {
  it.skipIf(!isLinux)('returns PPID for current process', () => {
    const ppid = getParentPid(process.pid);
    expect(ppid).toBe(process.ppid);
  });

  it.skipIf(!isLinux)('returns null for non-existent PID', () => {
    expect(getParentPid(999999999)).toBeNull();
  });

  it.skipIf(!isLinux)('returns null for PID 1', () => {
    expect(getParentPid(1)).toBeNull();
  });
});

describe('hasAgentEnvVar', () => {
  it('detects CLAUDECODE=1', () => {
    const env = new Map([['CLAUDECODE', '1']]);
    expect(hasAgentEnvVar(env)).toBe(true);
  });

  it('detects REDIACC_AGENT=1', () => {
    const env = new Map([['REDIACC_AGENT', '1']]);
    expect(hasAgentEnvVar(env)).toBe(true);
  });

  it('detects GEMINI_CLI=1', () => {
    const env = new Map([['GEMINI_CLI', '1']]);
    expect(hasAgentEnvVar(env)).toBe(true);
  });

  it('detects COPILOT_CLI=1', () => {
    const env = new Map([['COPILOT_CLI', '1']]);
    expect(hasAgentEnvVar(env)).toBe(true);
  });

  it('detects CURSOR_TRACE_ID (any value)', () => {
    const env = new Map([['CURSOR_TRACE_ID', 'some-trace']]);
    expect(hasAgentEnvVar(env)).toBe(true);
  });

  it('ignores CLAUDECODE=true (wrong value)', () => {
    const env = new Map([['CLAUDECODE', 'true']]);
    expect(hasAgentEnvVar(env)).toBe(false);
  });

  it('returns false when no agent vars', () => {
    const env = new Map([
      ['PATH', '/usr/bin'],
      ['HOME', '/root'],
    ]);
    expect(hasAgentEnvVar(env)).toBe(false);
  });

  it('returns false for empty map', () => {
    expect(hasAgentEnvVar(new Map())).toBe(false);
  });
});

describe('walkAncestors (Linux /proc)', () => {
  it.skipIf(!isLinux)('returns at least the current process', () => {
    const { ancestors, reachesTop } = walkAncestorsLinux();
    expect(ancestors[0].pid).toBe(process.pid);
    expect(reachesTop).toBe(true);
    // getParentPid has no parent for process 1, and the walk ends before it asks.
    expect(getParentPid(1)).toBeNull();
    expect(getParentPid(ancestors.at(-1)?.pid ?? 0)).toBeLessThanOrEqual(1);
  });

  it.skipIf(!isLinux)('only reports witnessed keys, never the full environment', () => {
    // PATH is set in every test environment but is not a witness key.
    const ancestors = walkAncestors();
    for (const a of ancestors) {
      expect(a.env.has('PATH')).toBe(false);
    }
  });

  it.skipIf(!isLinux)('does not spawn the helper on Linux', () => {
    walkAncestors();
    expect(mockRunAncestryHelper).not.toHaveBeenCalled();
  });
});

describe('isAgentByAncestry', () => {
  it.skipIf(!isLinux)('detects agent vars in current process via /proc', () => {
    // Our own process should have or not have agent vars based on the test runner environment
    const result = isAgentByAncestry();
    // Just verify it returns a boolean without crashing
    expect(typeof result).toBe('boolean');
  });

  it('returns false on darwin without spawning the helper (startup cost)', () => {
    setPlatform('darwin');
    expect(isAgentByAncestry()).toBe(false);
    expect(mockRunAncestryHelper).not.toHaveBeenCalled();
  });

  it('returns false on win32 without spawning the helper (startup cost)', () => {
    setPlatform('win32');
    expect(isAgentByAncestry()).toBe(false);
    expect(mockRunAncestryHelper).not.toHaveBeenCalled();
  });
});

describe('isOverrideLegitimate (Linux)', () => {
  it.skipIf(!isLinux)('returns boolean on Linux', () => {
    // The result depends on whether we're running inside an agent (e.g., Claude Code).
    // If CLAUDECODE=1 is in an ancestor, isOverrideLegitimate checks if the override
    // was set before the agent boundary. Just verify it doesn't crash.
    const result = isOverrideLegitimate();
    expect(typeof result).toBe('boolean');
  });
});

describe.each(['darwin', 'win32'])('helper-based ancestry on %s', (platform) => {
  beforeEach(() => {
    setPlatform(platform);
  });

  it('accepts an override present at the agent boundary', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { CLAUDECODE: '1' } }, // rdc child inherits agent var
        { pid: 50, env: { CLAUDECODE: '1', REDIACC_ALLOW_GRAND_REPO: '*' } }, // agent boundary
        { pid: 10, env: { REDIACC_ALLOW_GRAND_REPO: '*' } }, // user shell
      ])
    );
    expect(overrideOrigin()).toBe('person');
    expect(isOverrideLegitimate()).toBe(true);
  });

  it('rejects an override injected below the agent boundary', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { CLAUDECODE: '1', REDIACC_ALLOW_GRAND_REPO: '*' } }, // injected
        { pid: 50, env: { CLAUDECODE: '1' } }, // agent boundary — no override
        { pid: 10, env: {} },
      ])
    );
    expect(isOverrideLegitimate()).toBe(false);
  });

  it('accepts any override when no agent boundary exists', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { REDIACC_ALLOW_GRAND_REPO: 'mail' } },
        { pid: 10, env: {} },
      ])
    );
    expect(isOverrideLegitimate()).toBe(true);
  });

  it('asks the helper to witness only the agent markers and the two remaining overrides', () => {
    mockRunAncestryHelper.mockReturnValue(chain([{ pid: 100, env: {} }]));
    isOverrideLegitimate();
    const keys = mockRunAncestryHelper.mock.calls[0]?.[0] as readonly string[];
    expect(keys).toContain('REDIACC_ALLOW_GRAND_REPO');
    expect(keys).toContain(OVERRIDE_VAR_CLUSTER);
    // The config-edit override was removed; no ALLOW key beyond the two remaining opt-ins is witnessed.
    expect(keys.filter((k) => k.startsWith('REDIACC_ALLOW_')).sort()).toEqual([
      'REDIACC_ALLOW_CLUSTER_OPS',
      'REDIACC_ALLOW_GRAND_REPO',
    ]);
  });

  it('witnesses the cluster-ops override independently at the agent boundary', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { CLAUDECODE: '1' } }, // rdc child
        { pid: 50, env: { CLAUDECODE: '1', REDIACC_ALLOW_CLUSTER_OPS: '*' } }, // boundary
        { pid: 10, env: { REDIACC_ALLOW_CLUSTER_OPS: '*' } }, // user shell
      ])
    );
    expect(isOverrideLegitimate(OVERRIDE_VAR_CLUSTER)).toBe(true);
    // The grand override was NOT at the boundary, it must not ride on cluster's.
    expect(isOverrideLegitimate()).toBe(false);
  });

  it('rejects a cluster-ops override injected below the agent boundary', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { CLAUDECODE: '1', REDIACC_ALLOW_CLUSTER_OPS: '*' } }, // injected
        { pid: 50, env: { CLAUDECODE: '1' } }, // agent boundary — no override
      ])
    );
    expect(isOverrideLegitimate(OVERRIDE_VAR_CLUSTER)).toBe(false);
  });

  it('fails closed when the helper is unavailable', () => {
    mockRunAncestryHelper.mockReturnValue(null);
    expect(isOverrideLegitimate()).toBe(false);
    expect(overrideOrigin()).toBe('unverified');
    expect(walkAncestors()).toEqual([]);
  });

  it('fails closed when the helper reports an empty chain', () => {
    mockRunAncestryHelper.mockReturnValue(chain([]));
    expect(isOverrideLegitimate()).toBe(false);
    expect(overrideOrigin()).toBe('unverified');
  });

  it('spawns the helper once and caches the walk', () => {
    mockRunAncestryHelper.mockReturnValue(chain([{ pid: 100, env: {} }]));
    isOverrideLegitimate();
    isOverrideLegitimate(OVERRIDE_VAR_CLUSTER);
    overrideOrigin();
    walkAncestors();
    expect(mockRunAncestryHelper).toHaveBeenCalledTimes(1);
  });
});

describe.each(['darwin', 'win32'])('a chain that breaks off on %s', (platform) => {
  // The parent of the last process has exited, so no process above it is read.
  const broken = [
    { pid: 100, env: { CLAUDECODE: '1', REDIACC_ALLOW_GRAND_REPO: '*' } },
    { pid: 96, env: { CLAUDECODE: '1', REDIACC_ALLOW_GRAND_REPO: '*' } },
  ];

  beforeEach(() => {
    setPlatform(platform);
  });

  it('refuses an override when no process above the marker was read', () => {
    mockRunAncestryHelper.mockReturnValue(chain(broken));
    expect(isOverrideLegitimate()).toBe(false);
  });

  it('control: accepts the same chain once a process without the marker is read above it', () => {
    mockRunAncestryHelper.mockReturnValue(
      chain([...broken, { pid: 8, env: { REDIACC_ALLOW_GRAND_REPO: '*' } }])
    );
    expect(isOverrideLegitimate()).toBe(true);
  });
});

describe('the end of a chain that the helper read', () => {
  const MARKED = { REDIACC_AGENT: '1' };
  const ALLOWED = { REDIACC_ALLOW_GRAND_REPO: '*' };
  const agentCalls = { pid: 100, name: 'node.exe', env: { ...MARKED, ...ALLOWED } };
  const judge = (answer: RawChain, platform = 'win32') => {
    _resetAncestryCache();
    setPlatform(platform);
    mockRunAncestryHelper.mockReturnValue(answer);
    return overrideOrigin();
  };

  it('an override inside $(bash -c ...) of Git Bash, where the shell in between has ended, is not trusted', () => {
    // Windows shows the inner shell without the marker, and the outer one, which shows it, is out of reach.
    const inner = { pid: 90, name: 'bash.exe', env: {} };
    expect(judge(chain([agentCalls, inner], 'parent_gone'))).toBe('unverified');
    // Control: with the shell in between alive the walk reaches the outer one, and the agent is found.
    const outer = { pid: 80, name: 'bash.exe', env: MARKED };
    const worker = { pid: 70, name: 'Runner.Worker.exe', env: {} };
    expect(judge(chain([agentCalls, inner, outer, worker], 'unreadable', 'services.exe'))).toBe(
      'agent'
    );
  });

  const person = [
    agentCalls,
    { pid: 90, name: 'claude.exe', env: ALLOWED },
    { pid: 80, name: 'pwsh.exe', env: ALLOWED },
  ];
  it.each<[string, string, RawChain['end'], string, string, string]>([
    ['the desktop', 'explorer.exe', 'parent_gone', '', 'win32', 'person'],
    ['the desktop in other letters', 'Explorer.EXE', 'parent_gone', '', 'win32', 'person'],
    [
      'a service opened the window',
      'WindowsTerminal.exe',
      'unreadable',
      'svchost.exe',
      'win32',
      'person',
    ],
    ['ssh', 'cmd.exe', 'unreadable', 'sshd.exe', 'win32', 'person'],
    ['the sign-in of a terminal', 'zsh', 'unreadable', 'login', 'darwin', 'person'],
    ['an app that launchd started', 'Terminal', 'top', '', 'darwin', 'person'],
    [
      'a window whose opener has ended',
      'WindowsTerminal.exe',
      'parent_gone',
      '',
      'win32',
      'unverified',
    ],
    ['a program that cannot be read', 'cmd.exe', 'unreadable', 'setup.exe', 'win32', 'unverified'],
    ['one that has no name', 'cmd.exe', 'unreadable', '', 'win32', 'unverified'],
    ['more than the walk reads', 'explorer.exe', 'limit', '', 'win32', 'unverified'],
  ])('%s', (_case, name, end, above, platform, origin) => {
    expect(judge(chain([...person, { pid: 70, name, env: {} }], end, above), platform)).toBe(
      origin
    );
  });

  it('an agent above a process that cannot be read is found', () => {
    // The helper reads on above the sign-in of a terminal, which runs as root, and still names it as the end.
    const signIn = { pid: 60, name: 'login', env: {}, hidden: true };
    const shell = { pid: 70, name: 'zsh', env: ALLOWED };
    const own = [...person.slice(0, 2), shell, signIn, { pid: 50, name: 'Terminal', env: {} }];
    expect(judge(chain(own, 'unreadable', 'login'), 'darwin')).toBe('person');
    const outer = { pid: 50, name: 'zsh', env: MARKED };
    const started = [...person.slice(0, 2), shell, signIn, outer];
    expect(judge(chain(started, 'unreadable', 'login'), 'darwin')).toBe('agent');
  });

  it('a chain without a marker that breaks off is not trusted either', () => {
    const plain = [{ pid: 100, name: 'node.exe', env: ALLOWED }];
    expect(judge(chain(plain, 'parent_gone'))).toBe('unverified');
    expect(judge(chain(plain, 'top'))).toBe('person');
  });

  it('above a process that hides its variables, the next one has to hold the override', () => {
    const hidden = { pid: 90, name: 'zsh', env: {}, hidden: true };
    const app = (env: Record<string, string>) => ({ pid: 80, name: 'claude', env });
    expect(judge(chain([agentCalls, hidden, app(ALLOWED)]), 'darwin')).toBe('person');
    expect(judge(chain([agentCalls, hidden, app({})]), 'darwin')).toBe('unverified');
    expect(judge(chain([agentCalls, hidden]), 'darwin')).toBe('unverified');
  });

  it('nobody above the agent is a witness when every process there hides its variables', () => {
    const hidden = (pid: number) => ({ pid, name: 'zsh', env: ALLOWED, hidden: true });
    expect(judge(chain([agentCalls, hidden(90), hidden(80)]), 'darwin')).toBe('unverified');
    // Control: the first one that shows them, above any number of hidden ones, is asked.
    const app = { pid: 70, name: 'Terminal', env: ALLOWED };
    expect(judge(chain([agentCalls, hidden(90), hidden(80), app]), 'darwin')).toBe('person');
  });
});

describe('unsupported platforms', () => {
  it('fails closed without spawning the helper', () => {
    setPlatform('freebsd');
    expect(isOverrideLegitimate()).toBe(false);
    expect(overrideOrigin()).toBe('unverified');
    expect(walkAncestors()).toEqual([]);
    expect(mockRunAncestryHelper).not.toHaveBeenCalled();
  });
});

/** A process of a stand-in chain, from rdc upward. `closed` is one that this user cannot read. */
interface StandIn {
  name: string;
  env?: Record<string, string>;
  closed?: boolean;
  /** It ends during the walk, before its parent is read. */
  ended?: boolean;
  kind?: ReturnType<ProcReader['kind']>;
}

const SET = { REDIACC_ALLOW_GRAND_REPO: '*' };
const AGENT = { CLAUDECODE: '1' };

function walkStandIn(processes: StandIn[]) {
  const at = (pid: number): StandIn | undefined => processes[pid - 100];
  return walkAncestorsLinux(100, {
    environ: (pid) => {
      const process = at(pid);
      return process && !process.closed ? new Map(Object.entries(process.env ?? {})) : null;
    },
    parent: (pid) => {
      if (at(pid)?.ended) return null;
      return at(pid + 1) ? pid + 1 : 0;
    },
    kind: (pid) => at(pid)?.kind ?? 'program',
  });
}

/** The agent's own shell and rdc in it, below what the case names. */
const inAgent = (env: Record<string, string>, ...above: StandIn[]): StandIn[] => [
  { name: 'rdc', env: { ...AGENT, ...env } },
  { name: 'bash', env: { ...AGENT, ...env } },
  ...above,
];
const sessionManager: StandIn = { name: 'systemd', closed: true };

describe('the ways a person starts an agent, with the override set before', () => {
  it.each<[string, StandIn[]]>([
    [
      'a terminal',
      inAgent(
        SET,
        { name: 'claude', env: SET },
        { name: 'zsh' },
        { name: 'kitty' },
        sessionManager
      ),
    ],
    [
      'tmux',
      inAgent(
        SET,
        { name: 'claude', env: SET },
        { name: 'bash' },
        { name: 'tmux: server' },
        sessionManager
      ),
    ],
    [
      'screen',
      inAgent(
        SET,
        { name: 'claude', env: SET },
        { name: 'bash' },
        { name: 'screen' },
        sessionManager
      ),
    ],
    [
      'ssh to a machine',
      inAgent(SET, { name: 'claude', env: SET }, { name: 'bash' }, { name: 'sshd', closed: true }),
    ],
    [
      'one command over ssh',
      inAgent(SET, { name: 'claude', env: SET }, { name: 'sshd', closed: true }),
    ],
    [
      'the desktop app',
      inAgent(
        SET,
        { name: 'claude', env: SET },
        { name: 'claude-desktop', env: SET },
        sessionManager
      ),
    ],
    ['a devcontainer', inAgent(SET, { name: 'claude', env: SET })],
    [
      'a devcontainer in an editor',
      inAgent(
        SET,
        { name: 'claude', env: SET },
        { name: 'bash' },
        { name: 'node' },
        { name: 'sh' }
      ),
    ],
    [
      'sudo between the agent and rdc, read as root',
      [
        { name: 'rdc', env: { ...AGENT, ...SET } },
        { name: 'sudo', env: { ...AGENT, ...SET } },
        ...inAgent(SET, { name: 'claude', env: SET }, { name: 'bash' }),
      ],
    ],
    [
      'an agent started under sudo',
      inAgent(SET, { name: 'claude', env: SET }, { name: 'sudo', closed: true }),
    ],
    [
      'an MCP server of an app',
      [
        { name: 'rdc', env: { REDIACC_AGENT: '1', ...SET } },
        { name: 'rdc', env: SET },
        { name: 'claude-desktop' },
        sessionManager,
      ],
    ],
    [
      'an agent marker set in the terminal itself',
      [{ name: 'rdc', env: { REDIACC_AGENT: '1', ...SET } }, { name: 'bash' }, { name: 'kitty' }],
    ],
  ])('%s', (_way, processes) => {
    expect(judgeOrigin(walkStandIn(processes), OVERRIDE_VAR_GRAND)).toBe('person');
    // Control: the same way with an override that only the agent's shell has.
    const later = processes.map((p, i) => ({
      ...p,
      env: Object.fromEntries(
        Object.entries(p.env ?? {}).filter(([key]) => i === 0 || key !== OVERRIDE_VAR_GRAND)
      ),
    }));
    const markers = later.filter((p) => hasAgentEnvVar(new Map(Object.entries(p.env)))).length;
    if (markers > 1) {
      expect(judgeOrigin(walkStandIn(later), OVERRIDE_VAR_GRAND)).toBe('agent');
    }
  });
});

describe('an origin that cannot be verified', () => {
  it.each<[string, StandIn[]]>([
    ['nothing was read above the agent marker', inAgent(SET, sessionManager)],
    ['a service manager started it', inAgent(SET, { name: 'systemd', kind: 'service-manager' })],
    ['the name of the starter cannot be read', inAgent(SET, { name: '', kind: 'unknown' })],
    ['no process was read', [{ name: 'rdc', closed: true }]],
    [
      'the chain is longer than the walk',
      [
        ...inAgent(SET, { name: 'claude', env: SET }),
        ...Array.from({ length: 62 }, () => ({ name: 'bash' })),
      ],
    ],
  ])('%s', (_case, processes) => {
    expect(judgeOrigin(walkStandIn(processes), OVERRIDE_VAR_GRAND)).toBe('unverified');
  });

  it('an agent above a process that this user cannot read is found', () => {
    // A process of another user shows its name and its parent only.
    const cleared: StandIn[] = [
      { name: 'rdc', env: SET },
      { name: 'sudo', closed: true },
    ];
    const agent = inAgent({}, { name: 'claude' }, { name: 'zsh' }, sessionManager);
    expect(judgeOrigin(walkStandIn([...cleared, ...agent]), OVERRIDE_VAR_GRAND)).toBe('agent');
    // Control: a person's own sudo, with no agent above it.
    const own = [...cleared, { name: 'zsh' }, sessionManager];
    expect(judgeOrigin(walkStandIn(own), OVERRIDE_VAR_GRAND)).toBe('person');
  });

  it('a process that shows not even its name ends the walk before the top', () => {
    const invisible: StandIn = { name: '', kind: 'unknown', closed: true };
    const below = [{ name: 'rdc', env: SET }, { name: 'zsh' }];
    expect(judgeOrigin(walkStandIn([...below, invisible]), OVERRIDE_VAR_GRAND)).toBe('unverified');
    expect(judgeOrigin(walkStandIn([...below, sessionManager]), OVERRIDE_VAR_GRAND)).toBe('person');
  });

  it('a process that ends during the walk hides what stands above it', () => {
    const chainOf = (ended: boolean): StandIn[] => [
      { name: 'rdc', env: SET },
      { name: 'zsh', ended },
      { name: 'zsh', env: AGENT },
      sessionManager,
    ];
    expect(judgeOrigin(walkStandIn(chainOf(true)), OVERRIDE_VAR_GRAND)).toBe('unverified');
    expect(judgeOrigin(walkStandIn(chainOf(false)), OVERRIDE_VAR_GRAND)).toBe('agent');
  });

  it('above a hidden process, a service manager that holds the override is no witness', () => {
    const above = (kind: StandIn['kind']): StandIn[] =>
      inAgent(SET, { name: 'zsh', closed: true }, { name: 'x', env: SET, kind });
    expect(judgeOrigin(walkStandIn(above('service-manager')), OVERRIDE_VAR_GRAND)).toBe(
      'unverified'
    );
    expect(judgeOrigin(walkStandIn(above('program')), OVERRIDE_VAR_GRAND)).toBe('person');
  });

  it('control: a chain of just the longest walk is judged', () => {
    const processes = [
      ...inAgent(SET, { name: 'claude', env: SET }),
      ...Array.from({ length: 61 }, () => ({ name: 'bash' })),
    ];
    expect(judgeOrigin(walkStandIn(processes), OVERRIDE_VAR_GRAND)).toBe('person');
  });

  it.each([
    ['launchd', 'unverified'],
    ['svchost.exe', 'unverified'],
    ['Services.exe', 'unverified'],
    ['', 'unverified'],
    ['explorer.exe', 'person'],
    ['Terminal', 'person'],
  ])('the helper names the starter %j: %s', (name, origin) => {
    setPlatform('darwin');
    mockRunAncestryHelper.mockReturnValue(
      chain([
        { pid: 100, env: { ...AGENT, ...SET } },
        { pid: 50, name, env: {} },
      ])
    );
    expect(overrideOrigin()).toBe(origin);
  });

  it('the helper says that the chain is longer', () => {
    setPlatform('win32');
    mockRunAncestryHelper.mockReturnValue(
      chain(
        [
          { pid: 100, env: { ...AGENT, ...SET } },
          { pid: 50, env: {} },
        ],
        'limit'
      )
    );
    expect(overrideOrigin()).toBe('unverified');
  });
});

describe('what a Linux process is', () => {
  const shellGroup = '0::/user.slice/user-1000.slice/user@1000.service/app.slice/kitty.scope';
  it.each([
    ['a shell', { cgroup: shellGroup, comm: 'zsh', exe: '/usr/bin/zsh' }, 'program'],
    ['a program of another user', { cgroup: '', comm: 'sshd', exe: '' }, 'program'],
    [
      'a program that was updated',
      { cgroup: '', comm: 'node', exe: '/a/node (deleted)' },
      'program',
    ],
    [
      'a shell where init keeps all',
      { cgroup: '0::/init.scope', comm: 'bash', exe: '' },
      'program',
    ],
    ['a service manager by name', { cgroup: '', comm: 'systemd', exe: '' }, 'service-manager'],
    ['a service manager by file', { cgroup: '', comm: 'x', exe: '/sbin/tini' }, 'service-manager'],
    [
      'the manager of the services of a user',
      { cgroup: '0::/user.slice/user-0.slice/user@0.service/init.scope', comm: 'x', exe: '/bin/x' },
      'service-manager',
    ],
    ['one without a name', { cgroup: shellGroup, comm: '', exe: '/usr/bin/zsh' }, 'unknown'],
  ])('%s', (_what, entries, kind) => {
    expect(linuxKind((entry) => entries[entry])).toBe(kind);
  });
});
