# Consolidated Dockerfile for the Rediacc server image.
#
# Builds the customer-facing self-hosted image:
#   --target onprem  -> ghcr.io/rediacc/server       (customer-facing self-hosted)
#
# (The hosted/cloud account server runs on Cloudflare Workers via
#  private/account/src/entry/cloudflare.ts, not a Docker image.)
#
# The build CONTEXT must contain these pre-staged directories (CI populates
# them by downloading the matching artifacts from build-www, build-cli, and
# build-renet jobs; the local-dev wrapper at
# .ci/rediacc_ci/ops/build_server.py stages them from local source builds):
#
#   ./www-assets/         packages/www/dist           (marketing site)
#   ./account-web-assets/ private/account/web/dist    (account portal SPA)
#   ./cli-npm/            packages/cli npm tarball    (CLI release artifact)
#   ./binaries/           renet-linux-{amd64,arm64}   (with embedded CRIU/rsync
#                                                      and ACCOUNT_ED25519_PUBLIC_KEY
#                                                      already baked in)
#
# Why renet binaries are pre-built and not built inside this Dockerfile:
# the renet binary embeds CRIU/rsync via go:embed assets/*. Those .gz
# files are extracted from the rediacc/renet image by build-renet.sh, which
# requires running on a real Linux host with Docker available -- not possible
# inside an in-Docker `go build` step. The previous Dockerfiles all silently
# produced asset-less renet binaries that refused to operate at runtime.
#
# Build (CI / local with staged context):
#   docker buildx build --file Dockerfile --target onprem --tag ... .
#
# Build (local with the wrapper):
#   PYTHONPATH=.ci python3 -m rediacc_ci.ops.build_server onprem

ARG NODE_IMAGE=node:26-alpine
ARG ACCOUNT_ENTRY=on-premise          # the self-hosted account server entry
# The one npm (.devcontainer/toolchain.env NPM_VERSION, which this build context
# cannot reach; check:ci-lockfile asserts the two agree). The image's bundled npm is
# not the pin, and two npm minors can read and write a lockfile differently.
ARG NPM_VERSION=12.2.3

# =============================================================================
# Stage 1: account-builder
# Build the account server bundle. Variant-specific via ACCOUNT_ENTRY.
# esbuild bundles every dependency except better-sqlite3, and its
# tree-shaker eliminates unreached code paths when bundling from the
# on-premise entry (no Stripe, no admin routes, no SES).
#
# better-sqlite3 stays EXTERNAL because it cannot be bundled: its loader
# (lib/binding.js) finds the native addon at
# path.join(__dirname, '..', 'prebuilds', '<platform>-<arch>.node'). Inlined
# into an ESM bundle that __dirname is undefined (Node 24 refuses the module
# with ERR_AMBIGUOUS_MODULE_SYNTAX, since the bundle also holds top-level
# await), and no .node file would sit beside it anyway. The package ships
# N-API prebuilds for the platforms it supports, so no compile is needed (the
# stage fails the build if none matches): the stage below stages the package's lib/ plus the one prebuild this platform loads,
# and the runtime stage puts it at /app/account/node_modules next to the
# bundle, where Node resolves the external import.
# =============================================================================
FROM ${NODE_IMAGE} AS account-builder
ARG ACCOUNT_ENTRY
ARG NPM_VERSION
RUN npm install -g "npm@${NPM_VERSION}" --no-audit --no-fund
WORKDIR /app
COPY package*.json ./
# Root tsconfig.json is needed because packages/shared/tsconfig.json extends
# ../../tsconfig.json. Without this, tsc silently falls back to defaults
# (no target, no lib, no paths) and the shared build fails with TS2802
# (RegExpStringIterator iteration) and TS1501 (regex flag) errors.
COPY tsconfig.json ./
COPY packages/shared/package*.json packages/shared/
COPY private/account/package*.json private/account/
# Install workspace deps (only packages listed in root workspaces).
# private/account is NOT a workspace member, so its deps must be installed
# separately below. --ignore-scripts skips postinstall hooks here to avoid
# running better-sqlite3 native rebuilds we don't need at this stage.
RUN npm ci --ignore-scripts
COPY packages/shared packages/shared
RUN npm run build -w @rediacc/shared
COPY private/account private/account
WORKDIR /app/private/account
# Install private/account's own deps (zod 3.x, hono, drizzle, etc).
# Without this, tsc would walk up to /app/node_modules and resolve `zod`
# to whatever bridge-tests pulled in (zod 4.x), which causes a cascade
# of TS2307/TS1259 errors in the type-only checks.
RUN npm ci --ignore-scripts
RUN npm run build
# scripts/onprem-bundle.ts is the one bundler of the Node entries; it runs the
# esbuild private/account's own lockfile pins, writes the detector's WASM beside
# the bundle, and is what private/account's tests resolve the bundle with.
RUN node scripts/onprem-bundle.ts ${ACCOUNT_ENTRY}
# Stage better-sqlite3 for the runtime: package.json, LICENSE, lib/, and the
# prebuild its own getPrebuildPath() picks on this platform (the build stage
# shares the runtime's base image and target platform, so it is the one the
# runtime loads). The final node -e opens an in-memory database through the
# staged copy, so a missing or wrong binary fails the build, not the boot.
RUN set -e; \
    pkg=node_modules/better-sqlite3; \
    out=dist/runtime/node_modules/better-sqlite3; \
    prebuild="$(node -p "require('./$pkg/lib/binding.js').getPrebuildPath() || ''")"; \
    test -n "$prebuild" || { echo "better-sqlite3 ships no prebuild for this platform" >&2; exit 1; }; \
    mkdir -p "$out/prebuilds"; \
    cp -R "$pkg/package.json" "$pkg/LICENSE" "$pkg/lib" "$out/"; \
    cp "$prebuild" "$out/prebuilds/"; \
    cp -R drizzle dist/runtime/drizzle; \
    cp -R dist/wasm dist/runtime/wasm; \
    cd dist/runtime && node -e "new (require('better-sqlite3'))(':memory:').prepare('select 1').get()"

# =============================================================================
# Stage 2: report-fonts
# The fonts of the PDFs with their licenses, 22 MB, so that a server without
# internet draws every paper. The stage holds only what the program reads, so
# the layer stays as it is until a font changes. Every file is checked against
# its pin, and a missing or different one ends the build.
# =============================================================================
FROM ${NODE_IMAGE} AS report-fonts
WORKDIR /app/private/account
COPY private/account/src/services/pdf/report-font-pins.ts ./src/services/pdf/
COPY private/account/scripts/fetch-report-fonts.ts ./scripts/
COPY private/account/scripts/fonts/ ./scripts/fonts/
RUN node scripts/fetch-report-fonts.ts /report-fonts

# =============================================================================
# Stage 3: runtime-base
# Shared between both final targets. Assembles nginx + the account server
# bundle + all pre-built static assets + renet binaries into the runtime
# image. No source compilation here -- purely a stitching layer.
# =============================================================================
FROM ${NODE_IMAGE} AS runtime-base

# nginx>=1.30.7 carries the nginx2root fixes (CVE-2026-123007 and siblings);
# the floor refuses a stale Alpine base instead of shipping the vulnerable build.
RUN apk add --no-cache 'nginx>=1.30.7' coreutils

# Marketing site (root)
COPY ./www-assets/         /usr/share/nginx/html/
# Account portal SPA (/account/)
COPY ./account-web-assets/ /usr/share/nginx/html/account/

# Account server bundle (variant-specific), the external better-sqlite3 it
# imports, the forensics detector's WASM, and the drizzle migrations. runMigrations() reads
# <cwd>/drizzle (private/account/src/db/migrate.ts), so the working directory
# is /app/account, which the entrypoint's `node /app/account/bundle.js`
# inherits.
COPY --from=report-fonts /report-fonts /app/account/report-fonts
ENV REPORT_FONT_DIR=/app/account/report-fonts
COPY --from=account-builder /app/private/account/dist/runtime/ /app/account/
COPY --from=account-builder /app/private/account/dist/bundle.js /app/account/bundle.js
WORKDIR /app/account

# CLI npm tarball + release manifest for the install script
COPY ./cli-npm/ /usr/share/nginx/html/npm/
ARG VITE_APP_VERSION=latest
RUN mkdir -p /usr/share/nginx/html/releases/cli/stable && \
    cp /usr/share/nginx/html/npm/rediacc-cli-latest.tgz \
       /usr/share/nginx/html/releases/cli/stable/rediacc-cli-latest.tgz && \
    echo "{\"version\":\"${VITE_APP_VERSION}\",\"npm\":true}" > \
       /usr/share/nginx/html/releases/cli/stable/latest.json

# Renet binaries (pre-built by ci-build-renet.yml with embedded CRIU/rsync
# assets and ACCOUNT_ED25519_PUBLIC_KEY baked in via -X main.Version
# / -X .../keys.ProductionPublicKey ldflags).
COPY ./binaries/renet-linux-amd64 /usr/share/nginx/html/bin/renet-linux-amd64
COPY ./binaries/renet-linux-arm64 /usr/share/nginx/html/bin/renet-linux-arm64
RUN cd /usr/share/nginx/html/bin && \
    cp renet-linux-amd64 renet-linux-amd64-latest && \
    cp renet-linux-arm64 renet-linux-arm64-latest

# nginx + entrypoint
COPY .ci/docker/web/nginx.conf       /etc/nginx/http.d/default.conf
COPY .ci/docker/web/nginx-https.conf /etc/nginx/nginx-https.conf
COPY .ci/docker/web/entrypoint.sh    /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh && mkdir -p /etc/nginx/certs

EXPOSE 80 443
# The Hono account server exposes /health at the root (see app.ts), and
# nginx is configured to proxy / to the upstream account server.
# wget --tries=1 prevents the healthcheck from hanging on cold-start nginx, which listens on IPv4 alone, so not "localhost".
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD wget --tries=1 --quiet --output-document=/dev/null http://127.0.0.1/health || exit 1
ENTRYPOINT ["/docker-entrypoint.sh"]

# =============================================================================
# Final target: onprem
# Customer-facing self-hosted deployment, published to ghcr.io/rediacc/server.
# Bakes the upstream master public key as a runtime default for
# UPSTREAM_PUBLIC_KEY (used by the on-prem account server to verify
# customer-uploaded fresh delegation certs).
# =============================================================================
FROM runtime-base AS onprem
LABEL com.rediacc.variant=onprem
LABEL org.opencontainers.image.title="Rediacc Server (Self-Hosted)"
LABEL org.opencontainers.image.description="Self-hosted Rediacc server - marketing site, account API/portal, CLI, and renet binaries. This software contains encryption. European Union law forbids its supply to, and its use in, Russia, Belarus and North Korea. Licenses are not issued there."
LABEL org.opencontainers.image.source="https://github.com/rediacc/console"
LABEL org.opencontainers.image.version="${VITE_APP_VERSION}"

ENV ON_PREMISE_MODE=true \
    EMAIL_TRANSPORT=smtp

# UPSTREAM_PUBLIC_KEY_DEFAULT is consumed by entrypoint.sh, which exports it
# as UPSTREAM_PUBLIC_KEY when the customer didn't supply one. This removes
# one config variable from the standard install -- the master public key is
# the same for every customer (single global root of trust).
ARG ACCOUNT_ED25519_PUBLIC_KEY=
ENV UPSTREAM_PUBLIC_KEY_DEFAULT=${ACCOUNT_ED25519_PUBLIC_KEY}
