/**
 * The devcontainer pin inventory: each third-party tool pinned by an
 * `ARG <BASE>_VERSION` in .devcontainer/Dockerfile whose upstream is a GitHub release
 * list, and where those releases live, READ FROM THE PIN REGISTRY.
 *
 * Extracted from the retired devcontainer freshness gate for the same reason
 * embed-asset-sources.ts was extracted from its gate: scripts/gates/check-suppression-liveness.ts
 * imports the constants, and must not run a freshness check, network included, to get them.
 *
 * `base` matches the key parseDockerfileVersions() produces, lowercased. NOTE its
 * regex is /^ARG\s+([A-Z0-9]+)_VERSION=/ -- the base carries NO UNDERSCORE. So
 * BW_VERSION -> "bw" and GLAB_VERSION -> "glab", but AGENT_BROWSER_VERSION does
 * not match at all and would need the shared parser widened first.
 *
 * WHERE THE LIST LIVES. The `devcontainer:<tool>` entries of .ci/config/pins.json
 * are the inventory, and this list SELECTS BY DRIVER AND SOURCE, never by gate id:
 * every entry served by the `devcontainer` driver whose source is a `github-release`
 * with a repo and a tagPrefix, and whose version site is an `ARG <BASE>_VERSION` in
 * the Dockerfile. check:ci-pin-freshness judges every one of them through
 * scripts/lib/pins/drivers/devcontainer.ts (PLAN-tooling-code-reduction.md CR4c). The
 * devcontainer entries with another source (staticcheck and goimports on the Go proxy,
 * codex, gemini-cli and agent-browser on npm, glab with none) are not in this list;
 * check:ci-pin-freshness judges those through the same driver too.
 *
 * THE GO TOOLS, added when .devcontainer/Dockerfile stopped installing them at
 * `@latest`. Three of the five are watchable and two are not, and the two are
 * the interesting half:
 *
 *   staticcheck  dominikh/go-tools tags its RELEASES by date (2026.2.1) while
 *                the Go MODULE version of the same build is v0.8.1. `go install`
 *                speaks module versions, so v0.8.1 is what the Dockerfile pins,
 *                and isNewer() comparing 2026.2.1 against 0.8.1 would report a
 *                stale pin on every run forever. A watcher that is always red is
 *                worse than none.
 *   goimports    lives in golang/tools, which publishes 89 releases and every
 *                one of them is tagged `gopls/*` (measured 2026-09-06 over the
 *                newest 100). goimports is versioned by the x/tools module
 *                (v0.49.0) and has no release of its own to compare against, so
 *                there is nothing here for tagPrefix to select. Watching it would
 *                need a tag-list source rather than a release-list one, which is
 *                a different fetch than this gate makes.
 *
 * gopls IS watchable despite sharing that repo, precisely because `gopls/v` is
 * the prefix those 89 releases carry -- the same monorepo problem tagPrefix was
 * built for below, which is why it needed no new machinery.
 *
 * (Both paragraphs above name the source each Go tool reads in the registry: staticcheck
 * and goimports are `go-list` entries, which is how they are watched now.)
 */

import { loadRegistry, type PinEntry } from './pins/registry.js';

export interface DevcontainerPinSource {
  /** The registry id (`devcontainer:<name>`), which the gate's failure line names. */
  id: string;
  /** Dockerfile ARG base, lowercased (matches parseDockerfileVersions keys). */
  base: string;
  display: string;
  /** owner/repo on github.com. */
  repo: string;
  /**
   * Release-tag prefix, e.g. "cli-v". REQUIRED, and it is the reason this gate
   * cannot reuse the embed gate's /releases/latest call: bitwarden/clients is a
   * monorepo whose "latest release" is whichever of web/desktop/browser/cli
   * shipped most recently. Filtering the release LIST by this prefix is the only
   * way to ask "what is the newest CLI?".
   */
  tagPrefix: string;
}

const DOCKERFILE = '.devcontainer/Dockerfile';

/** The version ARG of a devcontainer entry's own Dockerfile site, when it is the `<BASE>_VERSION` form. */
function versionArg(e: PinEntry): string | undefined {
  const arg = e.sites.find(
    (s) => s.repo === '.' && s.file === DOCKERFILE && s.role === 'version' && s.arg
  )?.arg;
  return arg !== undefined && /^[A-Z0-9]+_VERSION$/.test(arg) ? arg : undefined;
}

/** Whether a devcontainer entry belongs in this list: a GitHub release source with a repo and a tagPrefix, and an `ARG <BASE>_VERSION` site. Pure. */
export function isReleaseListed(e: PinEntry): boolean {
  return (
    e.source.type === 'github-release' &&
    !!e.source.repo &&
    e.source.tagPrefix !== undefined &&
    versionArg(e) !== undefined
  );
}

function toSource(e: PinEntry): DevcontainerPinSource {
  const version = versionArg(e) as string;
  return {
    id: e.id,
    base: version.slice(0, -'_VERSION'.length).toLowerCase(),
    display: e.name,
    repo: e.source.repo as string,
    tagPrefix: e.source.tagPrefix as string,
  };
}

/** The `devcontainer` driver's release-listed entries; selected by driver and source shape, never by a gate id. */
export function devcontainerPinSources(entries: readonly PinEntry[]): DevcontainerPinSource[] {
  return entries.filter((e) => e.driver === 'devcontainer' && isReleaseListed(e)).map(toSource);
}

export const DEVCONTAINER_PIN_SOURCES: DevcontainerPinSource[] = devcontainerPinSources(
  loadRegistry().entries
);
