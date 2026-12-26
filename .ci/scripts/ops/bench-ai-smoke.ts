/**
 * The provider test of a bench config's AI profile, for `rediacc_ci.ops.bench_ai_provider smoke`.
 *
 *   REDIACC_CONFIG=<bench config> npx tsx .ci/scripts/ops/bench-ai-smoke.ts [<profile>]
 *
 * It runs the very smoke the portal's test on save runs (packages/cli/src/services/ai/smoke.ts
 * `runSmoke`, reached through POST /console/ai/test and the executor's /v1/ai/test route in
 * packages/cli/src/services/serve/ai-profile-routes.ts), on the same model builder (`createProviderModel`)
 * and the same profile: the config's `ai.providers.<profile>`, `ai.default` when none is named. The
 * executor decrypts that config with a CEK the browser grants; here the CLI's own config service
 * reads it with the device's enrolled key. Session plumbing is the only difference.
 *
 * Prints ONE JSON line on stdout: the SmokeResult plus `profile`, `model` and `authScheme`. The key
 * never leaves this process: it is not printed, and a provider message that quoted it would have it
 * replaced by `<redacted>` before the line is written. Exit 0 on a pass, 1 on a failed smoke, 2
 * when no profile resolves.
 */

import {
  createProviderModel,
  ProviderProfileError,
} from '../../../packages/cli/src/services/ai/provider.js';
import { runSmoke, type SmokeResult } from '../../../packages/cli/src/services/ai/smoke.js';
import { configService } from '../../../packages/cli/src/services/config/config-resources.js';
import { createSessionRedactor } from '../../../packages/cli/src/services/serve/ai-redactor.js';

/** The profile's key, kept only so an error line can be redacted. */
let profileKey: unknown;

interface AiSection {
  default?: string;
  providers?: Record<string, Record<string, unknown>>;
}

function redact(text: string, secret: unknown): string {
  return typeof secret === 'string' && secret.length > 0
    ? text.split(secret).join('<redacted>')
    : text;
}

/** The named profile, else the config's default one. */
async function pickProfile(): Promise<{ name?: string; profile?: Record<string, unknown> }> {
  const config = await configService.getCurrent();
  const ai = ((config as { ai?: AiSection } | null)?.ai ?? {}) as AiSection;
  const name = process.argv[2] ?? ai.default;
  return { name, profile: name ? ai.providers?.[name] : undefined };
}

/** The smoke, with a profile the model builder refuses answered the way the executor answers it. */
async function smoke(profile: Record<string, unknown>): Promise<SmokeResult> {
  try {
    // The builder requires the second net (provider.ts ProviderModelOptions.secretNet); the session
    // redactor over the current config is the one the executor's /v1/ai/test route passes.
    const secretNet = createSessionRedactor({
      config: (await configService.getCurrent()) ?? undefined,
    });
    return await runSmoke(createProviderModel(profile as never, { secretNet }));
  } catch (error) {
    if (!(error instanceof ProviderProfileError)) throw error;
    return {
      ok: false,
      reason: 'profile-refused',
      message: error.message,
      latencyMs: 0,
      observed: { tools: false, streaming: false },
    };
  }
}

async function main(): Promise<number> {
  const { name, profile } = await pickProfile();
  if (!name || !profile) {
    process.stdout.write(
      `${JSON.stringify({ ok: false, reason: 'no-profile', profile: name ?? null })}\n`
    );
    return 2;
  }
  profileKey = profile.key;
  const result = await smoke(profile);
  const line = {
    ...result,
    profile: name,
    model: profile.model ?? null,
    authScheme: profile.authScheme ?? null,
  };
  process.stdout.write(`${redact(JSON.stringify(line), profileKey)}\n`);
  return result.ok ? 0 : 1;
}

main().then(
  (rc) => process.exit(rc),
  (error: unknown) => {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    process.stderr.write(`bench-ai-smoke: ${redact(detail, profileKey)}\n`);
    process.exit(3);
  }
);
