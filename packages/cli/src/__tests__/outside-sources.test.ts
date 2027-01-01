/**
 * Nothing in the CLI or the Workers looks an app up at GitHub or at a registry of images by itself.
 *
 * WHY. The hosted command service leaves by addresses that many others share, so those sites turn it away at some point.
 * The account server asks for all of them (`POST app-lookup`), with keys that no container may hold, since commands of
 * customers run there. A new place that names one of the hosts fails this test: it asks the account server, or it is
 * written down here with the reason why it is no such request.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getCommand } from '@rediacc/shared/cli-contract';
import { WK_GH_API_BASE, WK_IMAGE_REGISTRY } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const HOSTS =
  /\b(?:api\.github\.com|(?:raw|objects)\.githubusercontent\.com|github\.com\/[\w.-]+\/[\w.-]+\/releases|(?:registry-1|auth|hub|index)\.docker\.(?:io|com)|https:\/\/(?:ghcr|quay)\.io)|\bWK_GH_(?:API_BASE|ORIGIN)\b/;

/** File to the reason why its mention is no look-up of the command service. */
const KNOWN: Record<string, string> = {
  'packages/cli/src/remote/vscode-server/code-server.ts': 'the machine of the customer loads it',
  'packages/cli/src/remote/vscode-server/openvscode.ts': 'the machine of the customer loads it',
  'packages/cli/src/services/tools/opentofu-pin.generated.ts':
    '`rdc tools install`, which the command service does not offer',
  'packages/shared/src/app-lookup/image-ref.ts': 'reads the name of an image and asks nothing',
};

function filesThatNameAHost(): string[] {
  const roots = ['packages/cli/src', 'packages/shared/src', 'workers'];
  const listed = execFileSync('git', ['ls-files', '--', ...roots], { cwd: ROOT, encoding: 'utf8' });
  return listed
    .split('\n')
    .filter((file) => /\.tsx?$/.test(file) && !/__tests__|\.test\.|\.d\.ts$/.test(file))
    .filter((file) => file !== 'packages/shared/src/config/well-known.generated.ts')
    .filter((file) => HOSTS.test(readFileSync(path.join(ROOT, file), 'utf8')));
}

describe('the sites that limit a shared address', () => {
  it('are named only where the command service asks nothing', () => {
    expect(new Set(filesThatNameAHost())).toEqual(new Set(Object.keys(KNOWN)));
  });

  it('and the command that loads from one is not offered there', () => {
    expect(getCommand('tools install')?.proxyCapable).toBe(false);
  });

  it.each([
    `fetch('${WK_GH_API_BASE}/repos/a/b')`,
    'fetch(`https://registry-1.docker.io/v2/${name}/tags/list`)',
    "get('https://hub.docker.com/v2/orgs/a')",
    'fetch(`https://ghcr.io/token`)',
    'fetch(`${WK_GH_API_BASE}/repos`)',
  ])('would be found in %s', (line) => expect(HOSTS.test(line)).toBe(true));

  it('control: the name of an image is no request', () => {
    expect(HOSTS.test(`image: ${WK_IMAGE_REGISTRY}/server:latest`)).toBe(false);
  });
});
