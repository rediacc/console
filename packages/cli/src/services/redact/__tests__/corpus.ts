/**
 * The redactor's test corpus. Every value is synthetic: the cases mirror the leak shapes of the
 * program's private case list (discovery report 08, section 2) with invented values, so no real
 * secret and no concrete leak transcript lives in this public tree.
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';

/** A repo secret the config knows by exact value (env-mode and file-mode delivery). */
export const DB_PASSWORD = 'p4ss-W0rd-shop-db-2026';
/** A cloud API token the config knows by exact value. */
export const CLOUD_TOKEN = 'hz7Qm2vXk9LpR4tYw8NcB3sD6fGjH1aZ';
/** A LUKS credential with characters every spelling escapes differently. */
export const LUKS_CREDENTIAL = 'Ab"c\\d e$f`g\'h/i+j=k&l?m%';
/** A short secret (below the minimum exact-match length). */
export const SHORT_SECRET = 'q9z2';

/** One leak case: the printed output and every substring that must not survive redaction. */
export interface LeakCase {
  name: string;
  printed: string;
  secrets: string[];
  /** Substrings that must survive (names, hosts, ports the model needs). */
  kept: string[];
}

const PRIVATE_KEY_BODY = [
  'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun',
  'VTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u+qKhbwKfBstIs+bMY2Zkp18gnTxK',
  'LxoS2tFczGkPLPgizskuemMghRniWaoLcyehkd3qqGElvW/VDL5AaWTg0nLVkjRo',
].join('\n');

export const LEAK_CASES: LeakCase[] = [
  {
    name: 'repo_exec env: env-mode repo secret plus app env',
    printed: [
      'PATH=/usr/local/bin:/usr/bin',
      `REDIACC_SECRET_DB_PASSWORD=${DB_PASSWORD}`,
      'POSTGRES_PASSWORD=hunter2hunter2',
      'STRIPE_KEY=sk_live_' + '51HxAbCdEfGhIjKlMnOpQrStUv',
      'SMTP_HOST=mail.example.com',
    ].join('\n'),
    secrets: [DB_PASSWORD, 'hunter2hunter2', 'sk_live_' + '51HxAbCdEfGhIjKlMnOpQrStUv'],
    kept: [
      'REDIACC_SECRET_DB_PASSWORD=',
      'POSTGRES_PASSWORD=',
      'STRIPE_KEY=',
      'SMTP_HOST=mail.example.com',
      'PATH=/usr/local/bin:/usr/bin',
    ],
  },
  {
    name: 'repo_cat .env: a database URL and an AWS key pair',
    printed: [
      'APP_URL=https://shop.example.com',
      `DATABASE_URL=postgres://shop:${DB_PASSWORD}@db:5432/shop`,
      'REDIS_URL=redis://cache:Zr8kLmN2pQ7v@redis.internal:6379/0',
      'AWS_ACCESS_KEY_ID=AKIA' + 'IOSFODNN7EXAMPLE',
      'AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    ].join('\n'),
    secrets: [
      DB_PASSWORD,
      'Zr8kLmN2pQ7v',
      'AKIA' + 'IOSFODNN7EXAMPLE',
      'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    ],
    kept: [
      'APP_URL=https://shop.example.com',
      'postgres://shop:',
      '@db:5432/shop',
      'redis://cache:',
      '@redis.internal:6379/0',
    ],
  },
  {
    name: 'repo_exec cat /run/secrets/DB_PASSWORD: a bare file-mode value',
    printed: `${DB_PASSWORD}\n`,
    secrets: [DB_PASSWORD],
    kept: [],
  },
  {
    name: 'repo_logs: a bearer JWT in an access log',
    printed:
      '2026-12-06 GET /api 200 host=api.example.com Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dQw4w9WgXcQabcdefghijk\n',
    secrets: ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dQw4w9WgXcQabcdefghijk'],
    kept: ['Bearer ', 'host=api.example.com', 'GET /api 200'],
  },
  {
    name: 'machine_status JSON: a container command line and a basicauth label',
    printed: JSON.stringify(
      {
        containers: [
          {
            name: 'cache',
            image: 'redis@sha256:4f1c2e7d9a0b3c5e6f8a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e',
            Command: 'redis-server --requirepass s3cr3tRedisPass --port 6379',
            Labels: {
              'traefik.http.middlewares.auth.basicauth.users':
                'admin:$apr1$H6uskkkW$IgXLP6ewTrSuBkTrqE8wj/',
            },
          },
        ],
      },
      null,
      2
    ),
    secrets: ['s3cr3tRedisPass', '$apr1$H6uskkkW$IgXLP6ewTrSuBkTrqE8wj/'],
    kept: [
      'redis-server --requirepass ',
      '--port 6379',
      'redis@sha256:4f1c2e7d9a0b3c5e6f8a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e',
      'admin:',
    ],
  },
  {
    name: 'an SSH private key with CRLF line ends',
    printed: `key follows\r\n-----BEGIN OPENSSH PRIVATE KEY-----\r\n${PRIVATE_KEY_BODY.replace(/\n/g, '\r\n')}\r\n-----END OPENSSH PRIVATE KEY-----\r\ndone\r\n`,
    secrets: PRIVATE_KEY_BODY.split('\n'),
    kept: ['key follows', 'done'],
  },
  {
    name: 'a JSON config dump: quoted key-value pairs',
    printed: `{"db_host": "db.internal", "db_password": "Xk2!mQ9#vL", "apiKey": "${CLOUD_TOKEN}", "port": 5432}`,
    secrets: ['Xk2!mQ9#vL', CLOUD_TOKEN],
    kept: ['"db_host": "db.internal"', '"db_password": ', '"apiKey": ', '"port": 5432'],
  },
  {
    name: 'prefixed provider and forge tokens',
    printed: [
      'gh auth: ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
      'slack: xoxb-' + '123456789012-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx',
      'openai: sk-proj-Ab3dEf6hIj9lMn2pQr5tUv8xYz1BcDeF',
      'stripe webhook: whsec_' + 'Ab3dEf6hIj9lMn2pQr5tUv8xYz1BcDeF',
      'gitlab: glpat-Ab3dEf6hIj9lMn2pQr5t',
      'rediacc: rdt_Ab3dEf6hIj9lMn2pQr5tUv8x',
    ].join('\n'),
    secrets: [
      'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
      'xoxb-' + '123456789012-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx',
      'sk-proj-Ab3dEf6hIj9lMn2pQr5tUv8xYz1BcDeF',
      'whsec_' + 'Ab3dEf6hIj9lMn2pQr5tUv8xYz1BcDeF',
      'glpat-Ab3dEf6hIj9lMn2pQr5t',
      'rdt_Ab3dEf6hIj9lMn2pQr5tUv8x',
    ],
    kept: ['gh auth: ', 'slack: ', 'openai: ', 'stripe webhook: ', 'gitlab: ', 'rediacc: '],
  },
];

/** Output the model needs whole: nothing in it is a secret, so redaction must return it unchanged. */
export const NEVER_REDACT: readonly string[] = [
  // GUIDs and network ids
  'repo shop:latest guid 7f3c9a2e-1b4d-4e8f-9a6c-2d5e8f1a3b7c network 2816',
  // image digests
  'image nginx@sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  'Digest: sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  // hostnames, IPs, ports, paths, emails
  'listening on mail.example.com:587 (10.0.3.17), spool /var/spool/postfix, admin ops@example.com',
  'ssh root@192.168.111.21 -p 22 -i /home/dev/.ssh/id_ed25519',
  'SSH_KEY_PATH=/home/dev/.ssh/id_ed25519',
  // secret digests and secret names (repo_secret_get and repo_secret_list)
  '{"key":"DB_PASSWORD","mode":"env","digest":"sha256:2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae"}',
  'DB_PASSWORD  env\nSTRIPE_KEY   file',
  'secret_name=DB_PASSWORD',
  // public keys and fingerprints
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl dev@laptop',
  '256 SHA256:uNiVztksCsDhcc0u9e8BujQXVUpKZIDTMczCvj3tD2s dev@laptop (ED25519)',
  '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEEVs/o5+uQbTjL3chynL4wXgUg2R9\nq9UU8I5mEovUf86QZ7kOBIjJwqnzD1omageEHWwHdBO6B+dFabmdT9POxg==\n-----END PUBLIC KEY-----',
  // counters beside secret-sounding words, and the tokens a model reads as numbers
  'token_count=1532 max_tokens: 4096 password_length=12',
  // machine, repo, datastore and strategy names
  `machine hostinger repo gitlab:prod datastore ${WK_DATASTORE_PATH} strategy nightly-r2`,
  // an error code and a plain sentence
  'AI_FORM_NOT_ANSWERED: the form was not answered; retry with a fresh form',
  // a long hex commit id and a base64-looking run (the catch-all the feedback scrubber uses would eat these)
  'commit 2207e9ffec4a1b3c5d7e9f0a2b4c6d8e0f1a3b5c merged into main',
] as const;

/**
 * One streamed output: the chunks arrive in order, a secret may be cut anywhere inside it, and the
 * redactor must mask the secret whole once the chunks are joined (the fence redacts the joined
 * output, never a lone chunk). Every value is synthetic.
 */
export interface SplitStream {
  name: string;
  /** The whole output the stream carries. */
  whole: string;
  /** Substrings that must not survive redaction of the joined chunks. */
  secrets: string[];
}

export const SPLIT_STREAMS: SplitStream[] = [
  {
    name: 'a known repo secret in an env line',
    whole: `starting app\nREDIACC_SECRET_DB_PASSWORD=${DB_PASSWORD}\nready\n`,
    secrets: [DB_PASSWORD],
  },
  {
    name: 'a known cloud token on a line of its own',
    whole: `provider hetzner\n${CLOUD_TOKEN}\ndone\n`,
    secrets: [CLOUD_TOKEN],
  },
  {
    name: 'a URL password no value list knows',
    whole: 'remote smb://backup:Gq7wPz3xNc@nas.lan/share mounted\n',
    secrets: ['Gq7wPz3xNc'],
  },
  {
    name: 'a key-value secret no value list knows',
    whole: 'POSTGRES_PASSWORD=hunter2hunter2\nSMTP_HOST=mail.example.com\n',
    secrets: ['hunter2hunter2'],
  },
  {
    name: 'a shaped token',
    whole: `charge ok\nSTRIPE_KEY=${'sk_live_'}51HxAbCdEfGhIjKlMnOpQrStUv\n`,
    secrets: [`${'sk_live_'}51HxAbCdEfGhIjKlMnOpQrStUv`],
  },
];
