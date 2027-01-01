/**
 * `rdc server bundle --out <dir>`: run online, writes everything an air-gapped box installs from:
 *
 *   images/server.tar, rustfs.tar, llama.tar, traefik.tar  each `docker save --platform linux/<arch>`
 *   images/manifest.txt                          the `<tar> <ref>` lines the template loads
 *   renet/renet-linux-<arch>                     this CLI's own renet
 *   cli/<platform>/rdc[.exe]                     with --with-cli: this CLI's release binaries
 *   models/                                      the stable detection models with their `.sig` (unless --no-models)
 *   ai/                                          the signed AI catalog and its GGUF objects (unless --no-ai)
 *   manifest.json, SHA256SUMS
 *   manifest.sig, signer.pub                     the per-build signature; its fingerprint is printed
 */

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { t } from '../../../i18n/index.js';
import { VERSION } from '../../../version.js';
import { outputService } from '../../core/output.js';
import { ServerError } from '../box.js';
import { type BundleArch, DEFAULT_BUNDLE_ARCH, type ServerDeps } from '../types.js';
import { type AiBundleOptions, fetchAi } from './ai.js';
import { fetchCliBinaries, parseCliPlatforms } from './cli-binaries.js';
import { bundleImages, serverRef } from './images.js';
import {
  BUNDLE_SCHEMA,
  type BundleManifest,
  IMAGE_LIST_FILE,
  imageListText,
  MANIFEST_FILE,
  type ManifestImage,
  SUMS_FILE,
  type SumEntry,
  sumsText,
  templateInfo,
} from './manifest.js';
import { fetchModels } from './models.js';
import { createBuildSigner, SIGNATURE_FILE, SIGNER_FILE } from './signing.js';

export interface BundleOptions extends AiBundleOptions {
  out: string;
  arch?: BundleArch;
  tag?: string;
  /** A locally present image to ship instead of pulling the registry's. */
  image?: string;
  /** `--with-cli`: comma-separated platform names whose CLI binaries ship in the bundle. */
  withCli?: string;
  /** `--no-models` sets false: the detection models ship unless this is false. */
  models?: boolean;
  /** `--no-ai` sets false: the on-prem AI models ship unless this is false. */
  ai?: boolean;
}

async function must(
  deps: ServerDeps,
  command: string,
  args: string[],
  failure: string
): Promise<void> {
  if ((await deps.local(command, args)) !== 0) throw new ServerError(failure);
}

/** Pull (unless the image is local), save and hash one image. */
async function saveImage(
  deps: ServerDeps,
  out: string,
  arch: BundleArch,
  image: { ref: string; file: string },
  pull: boolean
): Promise<ManifestImage> {
  const platform = `linux/${arch}`;
  if (pull) {
    outputService.info(t('commands.server.bundle.pulling', { image: image.ref, platform }));
    await must(
      deps,
      'docker',
      ['pull', '--platform', platform, image.ref],
      t('commands.server.bundle.errors.pullFailed', { image: image.ref })
    );
  }
  const file = join(out, image.file);
  outputService.info(t('commands.server.bundle.saving', { image: image.ref, file: image.file }));
  await must(
    deps,
    'docker',
    ['save', '--platform', platform, '-o', file, image.ref],
    t('commands.server.bundle.errors.saveFailed', { image: image.ref })
  );
  const inspected = await deps.localOut('docker', [
    'image',
    'inspect',
    '--format',
    '{{.Id}}',
    image.ref,
  ]);
  const digest = inspected.stdout.trim();
  if (inspected.code !== 0 || !digest) {
    throw new ServerError(t('commands.server.bundle.errors.inspectFailed', { image: image.ref }));
  }
  return { ref: image.ref, digest, file: image.file, sha256: await deps.sha256File(file) };
}

/** Save every image of the bundle, in the order the template loads them. */
async function saveImages(
  deps: ServerDeps,
  opts: BundleOptions,
  arch: BundleArch
): Promise<ManifestImage[]> {
  const images: ManifestImage[] = [];
  for (const image of bundleImages(serverRef(opts), opts.ai !== false)) {
    // A local `--image` is saved as it is; every other image is pulled for the target platform first.
    const local = image.name === 'server' && opts.image !== undefined;
    images.push(await saveImage(deps, opts.out, arch, image, !local));
  }
  return images;
}

/** The optional parts, fetched one after the other: CLI binaries, detection models, AI objects. */
async function fetchExtras(
  deps: ServerDeps,
  opts: BundleOptions,
  cliPlatforms: ReturnType<typeof parseCliPlatforms>
) {
  const cli = cliPlatforms.length > 0 ? await fetchCliBinaries(deps, opts.out, cliPlatforms) : [];
  const models = opts.models === false ? [] : await fetchModels(deps, opts.out);
  const ai = opts.ai === false ? [] : await fetchAi(deps, opts.out, opts);
  return { cli, models, ai };
}

export async function serverBundle(deps: ServerDeps, opts: BundleOptions): Promise<BundleManifest> {
  const arch = opts.arch ?? DEFAULT_BUNDLE_ARCH;
  if (opts.tag && opts.image) {
    throw new ServerError(t('commands.server.bundle.errors.tagAndImage'));
  }
  // Refused before docker runs: a dev build has no release to download, and a typo should not cost a pull.
  const cliPlatforms = opts.withCli === undefined ? [] : parseCliPlatforms(opts.withCli);
  await deps.makeDir(join(opts.out, 'images'));
  await deps.makeDir(join(opts.out, 'renet'));

  const images = await saveImages(deps, opts, arch);
  const renetFile = `renet/renet-linux-${arch}`;
  const renet = await deps.renetAsset(arch, join(opts.out, renetFile));
  const { cli, models, ai } = await fetchExtras(deps, opts, cliPlatforms);
  const listText = imageListText(images);
  const signer = createBuildSigner();
  const manifest: BundleManifest = {
    schema: BUNDLE_SCHEMA,
    cliVersion: VERSION,
    template: templateInfo(),
    renet: { version: renet.version, arch, file: renetFile, sha256: renet.sha256 },
    images,
    ...(cli.length > 0 && { cli }),
    ...(models.length > 0 && { models }),
    ...(ai.length > 0 && { ai }),
    imageList: createHash('sha256').update(listText).digest('hex'),
    keyId: signer.keyId,
    createdAt: new Date(deps.now()).toISOString(),
  };

  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
  await deps.writePrivate(join(opts.out, MANIFEST_FILE), manifestText);
  await deps.writePrivate(join(opts.out, IMAGE_LIST_FILE), listText);
  const sums: SumEntry[] = [
    ...images.map((i) => ({ file: i.file, sha256: i.sha256 })),
    { file: renetFile, sha256: renet.sha256 },
    ...cli.map((c) => ({ file: c.file, sha256: c.sha256 })),
    ...models,
    ...ai,
    { file: MANIFEST_FILE, sha256: await deps.sha256File(join(opts.out, MANIFEST_FILE)) },
    { file: IMAGE_LIST_FILE, sha256: await deps.sha256File(join(opts.out, IMAGE_LIST_FILE)) },
  ];
  await deps.writePrivate(join(opts.out, SUMS_FILE), sumsText(sums));
  await deps.writePrivate(join(opts.out, SIGNATURE_FILE), `${signer.sign(manifestText)}\n`);
  await deps.writePrivate(join(opts.out, SIGNER_FILE), `${signer.publicKey}\n`);
  outputService.success(t('commands.server.bundle.written', { dir: opts.out, arch }));
  outputService.info(t('commands.server.bundle.signer', { fingerprint: signer.fingerprint }));
  return manifest;
}
