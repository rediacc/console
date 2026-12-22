/**
 * The licence notices an AI bundle ships under `ai/licenses/` (PLAN-sma-onprem-ai OP10, D-21): the MIT text of
 * llama.cpp and one NOTICE naming every component, its version and its licence. The model licence texts come from
 * the signed catalog (each hashed against `file_sha256`); the NVIDIA Deep Learning Container License stays inside
 * the llama.cpp image as `/NGC-DL-CONTAINER-LICENSE` and travels with the image tar, unmodified.
 */

import { WK_LLAMA_CPP_IMAGE_REPO } from '@rediacc/shared/config/well-known.generated';
import type { CatalogEntry } from './catalog.js';

/** The operator's licence sign-off (worklist #3a041999, batch 4), recorded in each notice. */
export const LICENCE_SIGNOFF = '2026-12-18T20:39Z';

/** The pinned llama.cpp server image (`image:llama-cpp-server`) and the CUDA runtime it carries. */
const LLAMA_CPP_BUILD = 'b13024';
const CUDA_RUNTIME = '12.8.1';

export const LLAMA_CPP_LICENCE_FILE = 'MIT-llama.cpp.txt';
export const NOTICE_FILE = 'NOTICE.txt';

export const LLAMA_CPP_MIT = `MIT License

Copyright (c) 2023-2026 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/** The NOTICE of a bundle: every shipped model (version = pinned revision), llama.cpp and the CUDA runtime. */
export function buildNotice(
  entries: readonly CatalogEntry[],
  licenceFileOf: (e: CatalogEntry) => string
): string {
  const lines = [
    'Third-party components shipped in the Rediacc on-premise AI bundle',
    `Licence redistribution confirmed by the operator ${LICENCE_SIGNOFF}.`,
    '',
    "Models (the weights are the publisher's unmodified GGUF files)",
  ];
  for (const e of entries) {
    const f = e.files[0];
    const source = f ? `${f.repo} @ ${f.revision.slice(0, 12)}` : 'unknown source';
    lines.push(`- ${e.id}: ${source}; licence ${e.license.spdx}, text in ${licenceFileOf(e)}`);
  }
  lines.push(
    '',
    'Runtime',
    `- llama.cpp server ${LLAMA_CPP_BUILD} (${WK_LLAMA_CPP_IMAGE_REPO}): MIT, text in ${LLAMA_CPP_LICENCE_FILE}`,
    `- NVIDIA CUDA runtime ${CUDA_RUNTIME} inside the llama.cpp image: NVIDIA Deep Learning Container License,`,
    '  kept in the image as /NGC-DL-CONTAINER-LICENSE. It may run only on systems with NVIDIA GPUs and is',
    '  distributed only as part of this product, never as a stand-alone product.',
    '',
    'The Gemma and bge-m3 trademarks are not licensed. Nothing here implies NVIDIA, Google or BAAI endorsement.',
    ''
  );
  return lines.join('\n');
}
