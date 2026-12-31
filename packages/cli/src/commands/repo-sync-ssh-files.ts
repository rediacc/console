/** The key and the known hosts of one transfer, as files for rsync. */
import {
  createTempKnownHostsFile,
  createTempSSHKeyFile,
  removeTempKnownHostsFile,
  removeTempSSHKeyFile,
} from '../remote/ssh/index.js';

/** Hands the paths of the two files to `fn` and removes both afterwards. */
export async function withTempSshFiles<T>(
  details: { privateKey: string; known_hosts: string; host: string; port: number },
  fn: (keyFilePath: string, knownHostsPath: string) => Promise<T>
): Promise<T> {
  const keyFilePath = await createTempSSHKeyFile(details.privateKey);
  const knownHostsPath = await createTempKnownHostsFile(details.known_hosts, {
    host: details.host,
    port: details.port,
  });
  try {
    return await fn(keyFilePath, knownHostsPath);
  } finally {
    await removeTempSSHKeyFile(keyFilePath);
    await removeTempKnownHostsFile(knownHostsPath);
  }
}

export function buildSshOptions(knownHostsPath: string, port: number, keyFilePath: string): string {
  return `-o StrictHostKeyChecking=yes -o UserKnownHostsFile="${knownHostsPath}" -p ${port} -i "${keyFilePath}"`;
}
