#!/bin/sh
# Rediacc Console Web entrypoint script
# Generates runtime configuration and starts nginx
#
# Features:
# - Generate config.js from environment variables
# - Generate cli-packages.json metadata (checksums, versions)
# - Detect SSL certificates for HTTPS mode
# - Log startup configuration

set -e

# =============================================================================
# Environment defaults
# =============================================================================
export INSTANCE_NAME="${INSTANCE_NAME:-opensource}"
export API_URL="${API_URL:-/api}"
export ENABLE_DEBUG="${ENABLE_DEBUG:-false}"
export BUILD_TYPE="${BUILD_TYPE:-DEBUG}"
export HTTP_PORT="${HTTP_PORT:-80}"
export HTTPS_PORT="${HTTPS_PORT:-443}"
export JSON_URL="${JSON_URL:-/json}"

# =============================================================================
# Generate config.js
# =============================================================================
generate_config_js() {
    cat >/usr/share/nginx/html/config.js <<EOCONFIG
window.REDIACC_CONFIG = {
  instanceName: '${INSTANCE_NAME}',
  apiUrl: '${API_URL}',
  domain: window.location.hostname,
  httpPort: '${HTTP_PORT}',
  buildType: '${BUILD_TYPE}',
  enableDebug: '${ENABLE_DEBUG}',
  enableSandboxFallback: '${BUILD_TYPE}' === 'DEBUG' ? 'true' : 'false',
  version: '${VITE_APP_VERSION:-latest}',
  buildTime: '$(date -u +%Y-%m-%dT%H:%M:%SZ)',
  environment: '${BUILD_TYPE}' === 'RELEASE' ? 'production' : 'development',
  defaultLanguage: 'en',
  jsonUrl: '${JSON_URL}'
};

if (window.REDIACC_CONFIG.enableDebug === 'true') {
  console.log('Rediacc Configuration:', window.REDIACC_CONFIG);
}
EOCONFIG
}

# =============================================================================
# Generate cli-packages.json metadata
# =============================================================================
generate_cli_packages_json() {
    _json_file="/usr/share/nginx/html/cli-packages.json"
    _npm_dir="/usr/share/nginx/html/npm"
    _bin_dir="/usr/share/nginx/html/bin"
    _generated_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

    # Start JSON
    cat >"$_json_file" <<EOF
{
  "generatedAt": "${_generated_at}",
  "cli": {
    "packages": [
EOF

    # Add CLI packages
    _first_pkg=true
    if [ -d "$_npm_dir" ]; then
        for _tgz in "$_npm_dir"/*.tgz; do
            [ -f "$_tgz" ] || continue
            _filename="$(basename "$_tgz")"
            _size="$(stat -c%s "$_tgz" 2>/dev/null || stat -f%z "$_tgz" 2>/dev/null || echo 0)"
            _sha256="$(sha256sum "$_tgz" 2>/dev/null | cut -d' ' -f1 || shasum -a 256 "$_tgz" 2>/dev/null | cut -d' ' -f1 || echo "")"

            # Extract version from filename (rediacc-cli-X.Y.Z.tgz)
            _version="$(echo "$_filename" | sed -n 's/rediacc-cli-\([0-9.]*\)\.tgz/\1/p')"
            [ -z "$_version" ] && _version="latest"

            if [ "$_first_pkg" = true ]; then
                _first_pkg=false
            else
                echo "," >>"$_json_file"
            fi

            cat >>"$_json_file" <<PKGEOF
      {
        "filename": "${_filename}",
        "url": "/npm/${_filename}",
        "version": "${_version}",
        "size": ${_size},
        "sha256": "${_sha256}"
      }
PKGEOF
        done
    fi

    # Close packages array, start binaries
    cat >>"$_json_file" <<EOF

    ]
  },
  "renet": {
    "binaries": [
EOF

    # Add renet binaries
    _first_bin=true
    if [ -d "$_bin_dir" ]; then
        for _binary in "$_bin_dir"/renet-*; do
            [ -f "$_binary" ] || continue
            # Skip symlinks for main listing
            [ -L "$_binary" ] && continue

            _filename="$(basename "$_binary")"
            _size="$(stat -c%s "$_binary" 2>/dev/null || stat -f%z "$_binary" 2>/dev/null || echo 0)"
            _sha256="$(sha256sum "$_binary" 2>/dev/null | cut -d' ' -f1 || shasum -a 256 "$_binary" 2>/dev/null | cut -d' ' -f1 || echo "")"

            # Extract arch from filename (renet-linux-amd64)
            _arch="$(echo "$_filename" | sed 's/renet-linux-//')"

            if [ "$_first_bin" = true ]; then
                _first_bin=false
            else
                echo "," >>"$_json_file"
            fi

            cat >>"$_json_file" <<BINEOF
      {
        "filename": "${_filename}",
        "url": "/bin/${_filename}",
        "os": "linux",
        "arch": "${_arch}",
        "size": ${_size},
        "sha256": "${_sha256}"
      }
BINEOF
        done
    fi

    # Close JSON
    cat >>"$_json_file" <<EOF

    ]
  }
}
EOF

    echo "Generated cli-packages.json"
}

# =============================================================================
# Configure HTTPS if certificates are present
# =============================================================================
configure_https() {
    _cert_dir="/etc/nginx/certs"
    _https_conf="/etc/nginx/http.d/https.conf"
    _https_template="/etc/nginx/nginx-https.conf"

    if [ -f "$_cert_dir/cert.pem" ] && [ -f "$_cert_dir/key.pem" ]; then
        echo "SSL certificates detected, enabling HTTPS"
        if [ -f "$_https_template" ]; then
            cp "$_https_template" "$_https_conf"
            return 0
        else
            echo "Warning: nginx-https.conf template not found, HTTPS not enabled"
            return 1
        fi
    else
        echo "No SSL certificates found, running HTTP only"
        # Remove HTTPS config if it exists
        rm -f "$_https_conf"
        return 1
    fi
}

# =============================================================================
# Log startup configuration
# =============================================================================
log_startup() {
    _ssl_mode="HTTP only"
    [ -f "/etc/nginx/http.d/https.conf" ] && _ssl_mode="HTTP + HTTPS"

    echo "=========================================="
    echo "Starting Rediacc Console"
    echo "=========================================="
    echo "Instance Name: ${INSTANCE_NAME}"
    echo "Build Type:    ${BUILD_TYPE}"
    echo "API URL:       ${API_URL}"
    echo "Debug Mode:    ${ENABLE_DEBUG}"
    echo "SSL Mode:      ${_ssl_mode}"
    echo ""

    # List available packages
    if [ -d "/usr/share/nginx/html/npm" ]; then
        echo "CLI packages:"
        ls -la /usr/share/nginx/html/npm/*.tgz 2>/dev/null | awk '{print "  - " $NF}' || echo "  (none)"
    fi

    if [ -d "/usr/share/nginx/html/bin" ]; then
        echo "Renet binaries:"
        ls -la /usr/share/nginx/html/bin/renet-* 2>/dev/null | awk '{print "  - " $NF}' || echo "  (none)"
    fi

    echo "=========================================="
}

# =============================================================================
# Configure the account server backend (default: embedded 127.0.0.1:3000)
# =============================================================================
configure_account_backend() {
    [ -n "${ACCOUNT_BACKEND:-}" ] || return 0
    # https.conf is there only when certificates are mounted (configure_https)
    for _conf in /etc/nginx/http.d/default.conf /etc/nginx/http.d/https.conf; do
        [ -f "$_conf" ] || continue
        sed -i "s|set \$account_backend \"127.0.0.1:3000\"|set \$account_backend \"${ACCOUNT_BACKEND}\"|" "$_conf"
        # A sed that finds nothing succeeds, and the portal would then talk to the default address.
        if ! grep -qF "set \$account_backend \"${ACCOUNT_BACKEND}\"" "$_conf"; then
            echo "ERROR: ACCOUNT_BACKEND could not be set in $_conf" >&2
            exit 1
        fi
    done
}

# =============================================================================
# Main
# =============================================================================
main() {
    # Generate runtime configuration
    generate_config_js

    # Generate package metadata
    generate_cli_packages_json

    # Configure HTTPS if certificates are available
    configure_https || true

    # Default UPSTREAM_PUBLIC_KEY from the build-time bake when caller didn't
    # supply one. UPSTREAM_PUBLIC_KEY_DEFAULT is set by the onprem target of
    # the consolidated Dockerfile from the ACCOUNT_ED25519_PUBLIC_KEY build
    # arg. The cloud target leaves both unset, so this is a no-op there.
    # Customers can still override at runtime via `docker run -e UPSTREAM_PUBLIC_KEY=...`.
    export UPSTREAM_PUBLIC_KEY="${UPSTREAM_PUBLIC_KEY:-${UPSTREAM_PUBLIC_KEY_DEFAULT:-}}"

    # Start the account server, and when it CANNOT start, say why in a way the
    # operator can act on.
    #
    # This server is meant to run on-premise: the on-prem image bundles the
    # dedicated entry (Dockerfile: ARG ACCOUNT_ENTRY=on-premise -> esbuild
    # entry/on-premise.js -> /app/account/bundle.js), which carries the
    # delegation-cert loader and the auto-renew service. Suppressing it would
    # disable a designed component, so this does NOT do that.
    #
    # What it fixes is the un-enrolled state being ILLEGIBLE. The server's schema
    # requires ACCOUNT_ED25519_PRIVATE_KEY unconditionally
    # (private/account/src/types/env.ts: z.string().min(1)), and nothing in the
    # on-prem boot path provisions it, so on a fresh install the old
    # `if [ -f bundle.js ]` test launched a process that died instantly.
    # Verified locally against ghcr.io/rediacc/server:edge:
    #
    #   ZodError: ACCOUNT_ED25519_PRIVATE_KEY: expected string, received undefined
    #   Warning: account server exited with code 1
    #
    # plus a Node stack trace -- while nginx kept serving /health 200, so every
    # health check passed and nobody was told. Someone reading those logs
    # reasonably concludes the product is broken, when the true state is
    # "this box has not been enrolled yet".
    #
    # ACCOUNT_ED25519_PRIVATE_KEY is the right sentinel precisely because the schema
    # makes it mandatory: its absence GUARANTEES the crash rather than merely
    # suggesting it. Nothing that could have worked is prevented from starting.
    if [ -f /app/account/bundle.js ]; then
        if [ -n "${ACCOUNT_ED25519_PRIVATE_KEY:-}" ]; then
            echo "Starting account server on port 3000..."
            # SIGTERM ON CONTAINER STOP IS NORMAL, and the old unconditional
            # warning printed "exited with code 143" on every clean shutdown --
            # an alarming line for the one event that is not a fault.
            (
                node /app/account/bundle.js || {
                    _rc=$?
                    if [ "$_rc" -gt 128 ] && [ "$_rc" -lt 160 ]; then
                        echo "account server stopped by signal $((_rc - 128)) (raw $_rc)"
                    else
                        echo "Warning: account server exited with code $_rc"
                    fi
                }
            ) &
        elif [ -n "${ACCOUNT_ED25519_PUBLIC_KEY:-}${ACCOUNT_X25519_PRIVATE_KEY:-}${ACCOUNT_X25519_PUBLIC_KEY:-}${ACCOUNT_SERVER_API_KEY:-}${ACCOUNT_JWT_SECRET:-}" ]; then
            # PARTIALLY provisioned: some identity material arrived, the one key
            # the schema demands did not. That is a MISCONFIGURATION, not an
            # un-enrolled box, and the two must not print the same reassuring
            # message. A renamed or mistyped ACCOUNT_ED25519_PRIVATE_KEY lands here --
            # the box IS enrolled, and without this branch it would serve the
            # web UI forever, answer /health 200, and tell the operator that
            # everything is exactly as expected.
            echo "Account server NOT STARTED: MISCONFIGURED, not un-enrolled." >&2
            echo "  Other identity variables are set but ACCOUNT_ED25519_PRIVATE_KEY is empty." >&2
            echo "  An enrolled instance must have it; check for a renamed or misspelled" >&2
            echo "  variable in whatever provisions this container's environment." >&2
        else
            echo "Account server NOT STARTED: this instance has no identity keys yet."
            echo "  ACCOUNT_ED25519_PRIVATE_KEY is unset, and the server requires it, so starting it"
            echo "  would fail immediately with a schema error rather than serve anything."
            echo "  This is the expected state before enrolment. Serving the web UI only;"
            echo "  account requests fall through to ACCOUNT_BACKEND / ACCOUNT_SERVER_URL."
        fi
    fi

    configure_account_backend

    # Log startup info
    log_startup

    # Start nginx
    exec nginx -g "daemon off;"
}

main "$@"
