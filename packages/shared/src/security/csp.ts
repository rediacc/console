/**
 * The console's one Content-Security-Policy and the Trusted Types policies it names.
 *
 * Three servers send this policy and each reads it from here: the shared and company account
 * Workers (workers/account/src/security-headers.ts), the account Hono app on every route
 * (private/account/src/app.ts, which is the only header source an on-premise API response has),
 * and the on-premise nginx (.ci/docker/web/nginx-https.conf, a static file the parity test in
 * private/account/tests/integration/security-headers.test.ts holds equal to CONSOLE_CSP).
 *
 * `require-trusted-types-for 'script'` makes every HTML and script-URL sink in the portal take a
 * Trusted Type, so a string reaching `innerHTML`, `script.src`, `new Worker()` or
 * `serviceWorker.register()` throws unless one of the two policies below admits it:
 *
 * - `rediacc-static-svg` admits the compile-time architecture SVGs (ArchitectureDiagram.tsx), and
 *   only markup that starts with `<svg` and carries no script, foreign object, embedded document,
 *   event handler, `javascript:` URL or non-fragment reference.
 * - `default` is the browser's fallback for third-party code that passes plain strings. It admits
 *   HTML with no `<` (text cannot create an element: Radix Select's injected stylesheet, the
 *   markdown parser's named-entity decoder) and script URLs on this origin (the Vite-built
 *   workers, the service worker) or under the Turnstile loader path. It defines no
 *   `createScript`, so every string-to-code sink stays closed, as `script-src` already keeps it.
 *
 * `trusted-types` lists exactly these two names without `'allow-duplicates'`, so code that runs
 * after the portal installs them cannot register a second, looser `default`.
 */
import {
  WK_MEDIA_ORIGIN,
  WK_PRODUCT_DOMAIN,
  WK_SITE_ORIGIN,
} from '../config/well-known.generated.js';

/** The Trusted Types policy names the CSP admits, in the order `trusted-types` lists them. */
export const TRUSTED_TYPES_POLICY = {
  staticSvg: 'rediacc-static-svg',
  fallback: 'default',
} as const;

/** The Cloudflare Turnstile loader that @marsidev/react-turnstile injects as a script element. */
export const TURNSTILE_SCRIPT_PREFIX = 'https://challenges.cloudflare.com/turnstile/v0/';

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/** Directive name and source list, in header order. */
export const CONSOLE_CSP_DIRECTIVES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['default-src', ["'self'"]],
  // admits WebAssembly compilation only (the local Whisper speech model), not eval().
  ['script-src', ["'self'", "'wasm-unsafe-eval'", TURNSTILE_ORIGIN]],
  ['style-src', ["'self'", "'unsafe-inline'"]],
  ['img-src', ["'self'", 'data:']],
  ['font-src', ["'self'"]],
  // media.rediacc.com serves the local speech model files, which exceed the Workers static-asset limit.
  // The marketing origin answers one cookie-free HEAD: the reachability probe before the signed-in hint bounce (private/account web/src/lib/hint-bounce.ts, workers/www/src/session-hint.ts).
  ['connect-src', ["'self'", TURNSTILE_ORIGIN, WK_MEDIA_ORIGIN, WK_SITE_ORIGIN]],
  ['frame-src', ["'self'", TURNSTILE_ORIGIN]],
  // the config-session SharedWorker, the Whisper worker and the service worker, all same-origin.
  ['worker-src', ["'self'"]],
  ['form-action', ["'self'"]],
  ['base-uri', ["'self'"]],
  ['object-src', ["'none'"]],
  ['frame-ancestors', ["'none'"]],
  ['require-trusted-types-for', ["'script'"]],
  ['trusted-types', [TRUSTED_TYPES_POLICY.staticSvg, TRUSTED_TYPES_POLICY.fallback]],
  ['upgrade-insecure-requests', []],
];

/** The policy as one header value. */
export const CONSOLE_CSP: string = CONSOLE_CSP_DIRECTIVES.map(([name, sources]) =>
  [name, ...sources].join(' ')
).join('; ');

const HOSTED_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/;

/**
 * The origin of the MCP host that belongs to a hosted portal, `https://mcp.<portal host>`, or null for any other
 * host: on-premise and in development the portal serves `/mcp` itself.
 */
export function hostedMcpOrigin(host: string): string | null {
  return host.endsWith(`.${WK_PRODUCT_DOMAIN}`) && HOSTED_HOST.test(host)
    ? `https://mcp.${host}`
    : null;
}

/**
 * CONSOLE_CSP for a page served at `host`. The page where an AI client is authorized asks the region's MCP host who
 * is asking and hands it the grant, so a hosted portal may connect to that one more origin.
 */
export function consoleCspFor(host: string): string {
  const mcp = hostedMcpOrigin(host);
  if (mcp === null) return CONSOLE_CSP;
  return CONSOLE_CSP_DIRECTIVES.map(([name, sources]) =>
    [name, ...sources, ...(name === 'connect-src' ? [mcp] : [])].join(' ')
  ).join('; ');
}

/**
 * The policy for a plain-HTTP origin (the on-premise nginx without certificates): every directive of
 * CONSOLE_CSP except `upgrade-insecure-requests`, which would turn the page's own same-origin requests into
 * https ones that nothing answers.
 */
export const CONSOLE_CSP_HTTP: string = CONSOLE_CSP_DIRECTIVES.filter(
  ([name]) => name !== 'upgrade-insecure-requests'
)
  .map(([name, sources]) => [name, ...sources].join(' '))
  .join('; ');

/**
 * The same directives keyed in camelCase, the shape hono/secure-headers `contentSecurityPolicy`
 * takes. Hono writes each key back in kebab case and joins the lists with single spaces, so the
 * header it sends equals CONSOLE_CSP; the parity test checks the bytes.
 */
export function cspDirectivesCamelCase(): Record<string, string[]> {
  return Object.fromEntries(
    CONSOLE_CSP_DIRECTIVES.map(([name, sources]) => [
      name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      [...sources],
    ])
  );
}

const SVG_FORBIDDEN = [
  /<\s*(script|foreignObject|iframe|object|embed|use|image|animate|set|handler)\b/i,
  /\son[a-z]+\s*=/i,
  /javascript:/i,
  /\b(?:xlink:)?href\s*=\s*(?:["'](?!#)|(?!["']|#))/i,
  /<!\[CDATA\[/i,
] as const;

/** The `rediacc-static-svg` rule: compile-time SVG markup with nothing that can run or load. */
export function admitsStaticSvg(input: string): boolean {
  if (!/^\s*<svg[\s>]/.test(input)) return false;
  return !SVG_FORBIDDEN.some((pattern) => pattern.test(input));
}

/** The `default` HTML rule: markup with no `<` parses to text nodes only. */
export function admitsFallbackHTML(input: string): boolean {
  return !input.includes('<');
}

/** The `default` script-URL rule: http(s) on the document's own origin, or the Turnstile loader. */
export function admitsFallbackScriptURL(input: string, documentUrl: string): boolean {
  let url: URL;
  let base: URL;
  try {
    base = new URL(documentUrl);
    url = new URL(input, base);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.origin === base.origin) return true;
  return url.href.startsWith(TURNSTILE_SCRIPT_PREFIX);
}

/** What the portal needs from `window.trustedTypes`, typed structurally so no DOM lib is needed. */
export interface TrustedTypesFactoryLike {
  createPolicy(
    name: string,
    rules: {
      createHTML?: (input: string) => string | null;
      createScriptURL?: (input: string) => string | null;
    }
  ): { createHTML?(input: string): unknown; createScriptURL?(input: string): unknown };
}

/** Thrown when markup handed to the static-SVG policy fails its rule. */
export class StaticSvgRefused extends Error {
  constructor() {
    super('rediacc-static-svg refused markup that is not a static SVG');
    this.name = 'StaticSvgRefused';
  }
}

/**
 * Registers both policies and returns the static-SVG converter. A browser without Trusted Types
 * (`factory` undefined) enforces nothing, and the converter applies the same rule and returns the
 * string. The fallback rules return null on refusal, which makes the browser throw at the sink.
 */
export function installTrustedTypesPolicies(
  factory: TrustedTypesFactoryLike | undefined,
  documentUrl: string
): { staticSvgHTML(svg: string): string } {
  if (!factory) {
    return {
      staticSvgHTML(svg) {
        if (!admitsStaticSvg(svg)) throw new StaticSvgRefused();
        return svg;
      },
    };
  }
  const svgPolicy = factory.createPolicy(TRUSTED_TYPES_POLICY.staticSvg, {
    createHTML: (input) => {
      if (!admitsStaticSvg(input)) throw new StaticSvgRefused();
      return input;
    },
  });
  factory.createPolicy(TRUSTED_TYPES_POLICY.fallback, {
    createHTML: (input) => (admitsFallbackHTML(input) ? input : null),
    createScriptURL: (input) => (admitsFallbackScriptURL(input, documentUrl) ? input : null),
  });
  return {
    // A TrustedHTML value is accepted by every HTML sink; the string type is what the DOM
    // typings in use declare for `innerHTML`.
    staticSvgHTML: (svg) => svgPolicy.createHTML?.(svg) as string,
  };
}
