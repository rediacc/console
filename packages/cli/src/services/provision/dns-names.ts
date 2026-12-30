/** The names of the public DNS records that rdc writes: at a push, at the start of an app and at the creation of a cluster. */

import { parentRepoName } from '../../remote/repository/index.js';

/** The machine itself, and everything right below it. */
export const machineDnsNames = (machine: string, baseDomain: string): string[] => [
  `${machine}.${baseDomain}`,
  `*.${machine}.${baseDomain}`,
];

/** The addresses of an app. A fork answers below the name of its app, so the two share one record. */
export const repoDnsName = (machine: string, repo: string, baseDomain: string): string =>
  `*.${parentRepoName(repo)}.${machine}.${baseDomain}`;

/** A cluster, below the machine of its control node. */
export const clusterDnsNames = (machine: string, cluster: string, baseDomain: string): string[] => [
  `${cluster}.${machine}.${baseDomain}`,
  `*.${cluster}.${machine}.${baseDomain}`,
];
