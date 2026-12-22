import type { Tool } from './types';

/** Every tool the site may name, once. */
export const TOOLS = {
  'hetzner-cloud': { name: 'Hetzner Cloud', relation: 'runs-on' },
  digitalocean: { name: 'DigitalOcean', relation: 'runs-on' },
  'amazon-ec2': { name: 'Amazon EC2', relation: 'runs-on' },
  veeam: { name: 'Veeam', relation: 'alternative' },
  'aws-backup': { name: 'AWS Backup', relation: 'alternative' },
  comet: { name: 'Comet', relation: 'alternative' },
  coolify: { name: 'Coolify', relation: 'alternative' },
  'laravel-forge': { name: 'Laravel Forge', relation: 'alternative' },
  ploi: { name: 'Ploi', relation: 'alternative' },
} as const satisfies Record<string, Tool>;
