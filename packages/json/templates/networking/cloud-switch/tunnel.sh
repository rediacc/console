#!/bin/bash

CLOUDFLARE_TUNNEL_HOST="${CLOUDFLARE_TUNNEL_HOST:-"demo.rediacc.com"}"

CLOUDFLARE_DOCKER_IMAGE="cloudflare/cloudflared:2024.12.2"
CLOUDFLARE_TUNNEL_DOCKER="rediacc-template-cloudflared-docker"
CLOUDFLARE_TUNNEL_NAME="rediacc-template-cloudflared-tunnel-$(hostname)"
CLOUDFLARE_TUNNELED_SERVICE="http://localhost:5000"

FOLDER_HOST_CONFIG="./data/tunnel-config"
FOLDER_DOCKER_CONFIG="/home/nonroot/.cloudflared"

function _tunnel() {
    docker run \
      --name $CLOUDFLARE_TUNNEL_DOCKER \
      --network host                   \
      --rm                             \
      --volume $FOLDER_HOST_CONFIG:$FOLDER_DOCKER_CONFIG \
      $CLOUDFLARE_DOCKER_IMAGE tunnel --no-autoupdate "$@"
}

function _tunnel_detach() {
    docker run                         \
      --detach                         \
      --name $CLOUDFLARE_TUNNEL_DOCKER \
      --network host                   \
      --rm                             \
      --volume $FOLDER_HOST_CONFIG:$FOLDER_DOCKER_CONFIG \
      $CLOUDFLARE_DOCKER_IMAGE tunnel --no-autoupdate "$@"
}

# up() and setup() run as the unprivileged user, so there is no sudo. The folder is a sticky world-writable one owned by that user:
# the user writes the config file into it, the cloudflared container (uid 65532) writes its credentials, and neither can remove the other's files.
# Files the container created are removed by a one-shot container on the image the web service builds from.
CLEANUP_DOCKER_IMAGE="python:3.15-slim"

function _remove_tunnel_config() {
    [[ -d $FOLDER_HOST_CONFIG ]] || return 0
    docker run --rm --network none \
      --volume "$(cd "$FOLDER_HOST_CONFIG" && pwd):/config" \
      $CLEANUP_DOCKER_IMAGE find /config -mindepth 1 -delete
}

function setup() {
    down &> /dev/null

    _remove_tunnel_config                 && \
    mkdir -p ./data                       && \
    rm -rf $FOLDER_HOST_CONFIG            && \
    mkdir -m 1777 $FOLDER_HOST_CONFIG     && \
    _tunnel login
}

function get_tunnel_id() {
    _tunnel list --output json | jq -r ".[] | select(.name == \"$CLOUDFLARE_TUNNEL_NAME\") | .id"
}

function up() {
    docker stop $CLOUDFLARE_TUNNEL_DOCKER    &> /dev/null
    docker rm   $CLOUDFLARE_TUNNEL_DOCKER -f &> /dev/null

    local tunnel_id
    tunnel_id=$(get_tunnel_id)

    if [[ -z "$tunnel_id" ]]; then
        _tunnel create $CLOUDFLARE_TUNNEL_NAME || return $?
        tunnel_id=$(get_tunnel_id)
        local tunnel_config_yaml="$FOLDER_HOST_CONFIG/$tunnel_id.yaml"
        cat > "$tunnel_config_yaml" <<EOF
tunnel: $tunnel_id
credentials-file: $FOLDER_DOCKER_CONFIG/$tunnel_id.json
ingress:
    - hostname: $CLOUDFLARE_TUNNEL_HOST
      service: $CLOUDFLARE_TUNNELED_SERVICE
    - service: http_status:404
EOF
        chmod 644 "$tunnel_config_yaml" || return $?
    fi

    _tunnel route dns --overwrite-dns $tunnel_id $CLOUDFLARE_TUNNEL_HOST
    _tunnel_detach --config "$FOLDER_DOCKER_CONFIG/$tunnel_id.yaml" run $tunnel_id
}

function down() {
    docker stop $CLOUDFLARE_TUNNEL_DOCKER    &> /dev/null
    docker rm   $CLOUDFLARE_TUNNEL_DOCKER -f &> /dev/null

    local tunnel_id
    tunnel_id=$(get_tunnel_id)
    [[ -z "$tunnel_id" ]] && return

    _tunnel delete $tunnel_id                   && \
    rm -f $FOLDER_HOST_CONFIG/$tunnel_id.yaml && \
    echo $tunnel_id is deleted
}

