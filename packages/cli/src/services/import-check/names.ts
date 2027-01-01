/** Names read from a source: which are secrets, which image is a database, and a safe directory or repository name. */

/** A key that names a secret. Only used to point at names; every value is withheld whatever its name. */
const SECRET_NAME =
  /pass|secret|token|api_?key|private_?key|access_?key|credential|auth|dsn|salt|(^|_)(key|pw|pwd)$|(database|db|redis|mongo\w*|amqp|broker)_(url|uri)$/i;

export const looksSecret = (name: string): boolean => SECRET_NAME.test(name);

interface Engine {
  name: string;
  image: RegExp;
  /** The engine's own way to write a consistent copy while it runs, when it ships one. */
  dump?: string;
}

const ENGINES: readonly Engine[] = [
  {
    name: 'PostgreSQL',
    image: /^(postgres|postgresql|postgis|timescaledb(-ha)?|pgvector)$/,
    dump: 'pg_dumpall',
  },
  { name: 'MariaDB', image: /^mariadb$/, dump: 'mariadb-dump' },
  { name: 'MySQL', image: /^(mysql|mysql-server|percona|percona-server)$/, dump: 'mysqldump' },
  { name: 'MongoDB', image: /^(mongo|mongodb|mongodb-community-server)$/, dump: 'mongodump' },
  { name: 'Redis', image: /^(redis|redis-stack(-server)?)$/ },
  { name: 'Valkey', image: /^valkey$/ },
  { name: 'SQL Server', image: /^(mssql|server)$/ },
  { name: 'ClickHouse', image: /^clickhouse(-server)?$/ },
  { name: 'Elasticsearch', image: /^elasticsearch$/ },
  { name: 'OpenSearch', image: /^opensearch$/ },
  { name: 'InfluxDB', image: /^influxdb$/ },
  { name: 'Cassandra', image: /^cassandra$/ },
  { name: 'Neo4j', image: /^neo4j$/ },
  { name: 'CouchDB', image: /^couchdb$/ },
  { name: 'RabbitMQ', image: /^rabbitmq$/ },
];

/** The last path part of an image reference, without tag or digest. */
export const imageBase = (ref: string): string =>
  (ref.split('@')[0].split('/').pop() ?? '').split(':')[0];

/** The database engine an image reference names, or undefined. A custom image is not recognised, and not guessed at. */
export function engineOf(image: string): { name: string; dump?: string } | undefined {
  const base = imageBase(image);
  // `mssql/server` is the one engine whose image base says nothing alone.
  if (base === 'server' && !/mssql/.test(image)) return undefined;
  return ENGINES.find((e) => e.image.test(base));
}

/** Services the distribution installs that hold an application's data or front it. Units an administrator wrote are found by their path instead. */
const APP_UNIT =
  /^(postgresql|mysqld?|mariadb|mongod|redis|valkey|nginx|apache2|httpd|caddy|haproxy|php[\d.]*-fpm|tomcat\d*|rabbitmq-server|elasticsearch|opensearch|influxdb|grafana-server|memcached|jenkins|gitea|clickhouse-server)([@-].*)?\.service$/;

const OWN_UNIT_DIRS = [
  '/etc/systemd/system/',
  '/usr/local/lib/systemd/',
  '/run/systemd/system/',
] as const;

/** Tooling that keeps its units under /etc and is not an application to move. */
const TOOLING_UNIT = /^(snap\.|rediacc|renet|docker|containerd|k3s|kubelet|cloud-|user@|ssh)/;

export function isAppUnit(name: string, fragment: string): boolean {
  if (TOOLING_UNIT.test(name)) return false;
  return APP_UNIT.test(name) || OWN_UNIT_DIRS.some((dir) => fragment.startsWith(dir));
}

/** A name usable as a repository, service or directory name. */
export function slug(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return cleaned === '' ? 'app' : cleaned;
}

/** Hand out names under one parent, adding a number to a repeated one. */
export function uniqueNames(): (wanted: string) => string {
  const used = new Set<string>();
  return (wanted) => {
    let name = wanted;
    for (let n = 2; used.has(name); n += 1) name = `${wanted}-${n}`;
    used.add(name);
    return name;
  };
}
