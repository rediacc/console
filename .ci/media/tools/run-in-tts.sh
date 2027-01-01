#!/usr/bin/env bash
# Run a narration command inside the GPU image.
#
# THE SHARED GPU LEASE IS THE WHOLE POINT OF THIS WRAPPER. gpu_lock.py defaults its lease
# to /var/tmp/rediacc-gpu/rediacc-gpu.lock (gpu_lock.py:45), and a container's filesystem is
# its own, so without the bind mount below a
# containerised narration job and a host one each hold their own lease, both load VoxCPM,
# and the card OOMs. Two VoxCPM jobs do not degrade, they fail.
#
# MEDIA_GPU_LOCK_FILE is the lease's one knob (gpu_lock.py:20), and this wrapper is its
# production user: it points the container at the bind-mounted host lock.
#
# THE WHOLE DIRECTORY IS THE CONTRACT, not just that file. gpu_lock.py now runs the GPU as a
# budget of 12 VRAM tokens: slot files in <lock dir>/slots/ beside the old lock (which big
# jobs still take, for older processes), and the warm narration server (growth
# video_pipeline/tts_server.py, started through this wrapper) listens on
# <lock dir>/tts-server/narration.sock. Both live in the directory mounted at /gpulock, so
# host and container share them with no extra flag here.
#
# THE WORKSPACE IS MOUNTED AT ITS IDENTICAL HOST PATH, NOT AT /work. The callers
# (step4000_voiceover.py, tts_bridge.py) pass ABSOLUTE host paths for the script, the
# scenes file and the output dir, and set cwd to an absolute host path. The first cut of
# this wrapper mounted the repo at /work, and every one of those paths would have failed
# inside the container with "No such file or directory". Identical-path mounting is also
# what the repo's devbox already does, and for the same reason (a worktree's gitdir link
# is absolute).
#
# ENV IS FORWARDED SELECTIVELY: `docker run` starts from an empty environment, so the
# PYTHONPATH that step4000 sets for the bridge, and any MEDIA_TTS_/QWEN_/VOXCPM_ knob the
# operator exported, silently vanish unless passed with -e. PYTHONPATH's host value is
# valid inside precisely because of the identical-path mount.
#
# MODEL WEIGHTS live in ONE host directory, bind-mounted at HF_HOME=/models:
# MEDIA_TTS_MODELS_DIR, default private/generative/.models (git-ignored by that repository
# and by this one). It holds the HF cache layout (hub/models--<org>--<name>/snapshots/...)
# of openbmb/VoxCPM2, Qwen/Qwen3-ASR-1.7B and Qwen/Qwen3-ForcedAligner-0.6B, ~11 GB. A
# linked worktree has no private/generative of its own, so the default falls back to the
# main checkout's. The weights must never be committable in this public repository: a
# models directory inside this checkout that git does not ignore is refused.
#
# OFFLINE WHEN COMPLETE. When all four snapshots are present, HF_HUB_OFFLINE=1 is set
# (unless the caller set it), so a run never waits on the network for files it has. With a
# partial set the hub stays online and downloads the rest into the same directory.
#
# IPv4 ONLY. IPv6 to Hugging Face is broken on some hosts, and a download then hangs
# instead of failing over; the container gets net.ipv6.conf.all.disable_ipv6=1.
# HF_HUB_DISABLE_XET=1 is the default for the same reason (the xet transfer path stalled
# where plain HTTPS did not); every other HF_* variable is forwarded, except HF_HOME,
# which is this wrapper's to set.
#
# THE IMAGE TAG IS A CONTENT HASH of .ci/media/tts/Dockerfile, generative-pyproject.toml
# and tts-lock.txt (the exact Python stack the image installs), so editing any one of them
# rebuilds on the next run instead of reusing a stale image. `--print-tag` prints the tag and exits (pre-flight compares it).
# The build is also tagged rediacc/tts:local, the name older tooling uses.
#
#   REDIACC_NO_DOCKER=1   run on the host instead
#
# THIS FILE MOVED FROM .ci/docker/run-in-tts.sh (W10 phase 3), together with the image
# context it builds, which is now .ci/media/tts/. The narration wrapper is media, not
# generic docker plumbing: it exists to hold ONE GPU lease across the host/container
# boundary for the tutorial and solution pipelines, and it was the only thing under
# .ci/docker that the media pipeline owned. Its two siblings, run-in-render.sh and
# run-in-web.sh, are not media and stayed put.
#
# THE OLD PATH IS STILL A LIVE ENTRY POINT. .ci/docker/run-in-tts.sh is now a three-line
# exec shim, because the callers that matter -- step4000_voiceover.py in
# private/generative and tts_bridge.py in private/growth -- live in gitignored
# repositories this checkout cannot open, so their spelling of this path cannot be
# updated in the same change and cannot even be read to confirm what it is. The shim is
# what makes the relocation safe without them.
#
# HOW THE CONTRACT IS CHECKED FROM THIS SIDE, since the callers cannot be:
# .ci/rediacc_ci/tests/gates/test_gate_media_shims.py drives the OLD path, with docker absent,
# and requires argv, exit status, stdin and cwd to arrive here unaltered. It also
# freezes the environment-variable surface this wrapper reads, so a rename here that a
# cross-repo caller still spells the old way is red HERE rather than at the next
# narration run.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
CONTEXT="$ROOT/.ci/media/tts"
# Computed only where it is needed (the host path, REDIACC_NO_DOCKER=1, never asks for it).
image_tag() {
    # shellcheck source=../portable.sh
    . "$ROOT/.ci/media/portable.sh"
    printf 'rediacc/tts:%s\n' "$(cd "$CONTEXT" && "${MEDIA_SHA256[@]}" Dockerfile generative-pyproject.toml tts-lock.txt | "${MEDIA_SHA256[@]}" | cut -c1-12)"
}
LOCK_DIR="${MEDIA_GPU_LOCK_DIR:-/var/tmp/rediacc-gpu}"
TTS_MODELS=("${VOXCPM_MODEL_ID:-openbmb/VoxCPM2}" "${QWEN_ASR_MODEL_ID:-Qwen/Qwen3-ASR-1.7B}"
    "${QWEN_ASR_FORCED_ALIGNER_ID:-Qwen/Qwen3-ForcedAligner-0.6B}"
    "${MEDIA_TTS_MING_MODEL_ID:-inclusionAI/Ming-3.0-tts-0.5B}")

if [ "${1:-}" = "--print-tag" ]; then
    image_tag
    exit 0
fi

if [ "${REDIACC_NO_DOCKER:-0}" = "1" ] || ! command -v docker >/dev/null 2>&1; then
    [ "${REDIACC_NO_DOCKER:-0}" = "1" ] || echo "note: docker not found, running on the host" >&2
    exec "$@"
fi

IMAGE="$(image_tag)"
mkdir -p "$LOCK_DIR"
# The lease file must be writable by the CONTAINER's uid (the caller's, via -u below).
# gpu_lock.py opens it "a+", so a root-owned leftover from a root container turns every
# narration into PermissionError at first model load. Mode 666 is deliberate: whoever
# runs a narration on this box must be able to take the same lease, or the lease
# silently splits into per-user leases and two VoxCPM loads OOM the card.
LOCK_FILE="$LOCK_DIR/rediacc-gpu.lock"
[ -e "$LOCK_FILE" ] || (
    umask 000
    : >"$LOCK_FILE"
) 2>/dev/null || true
if [ ! -w "$LOCK_FILE" ]; then
    echo "FATAL: $LOCK_FILE is not writable by uid $(id -u)." >&2
    echo "       Remove or chown it; a lease this user cannot hold protects nothing." >&2
    exit 1
fi

MODELS_DIR="${MEDIA_TTS_MODELS_DIR:-$ROOT/private/generative/.models}"
if [ -z "${MEDIA_TTS_MODELS_DIR:-}" ] && [ ! -d "$ROOT/private/generative" ]; then
    common="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
    if [ -n "$common" ] && [ -d "$(dirname "$common")/private/generative" ]; then
        MODELS_DIR="$(dirname "$common")/private/generative/.models"
    fi
fi
if [ ! -d "$(dirname "$MODELS_DIR")" ]; then
    echo "FATAL: the models directory's parent $(dirname "$MODELS_DIR") does not exist." >&2
    echo "       Clone private/generative, or set MEDIA_TTS_MODELS_DIR to a host directory." >&2
    exit 1
fi
MODELS_DIR="$(realpath -m "$MODELS_DIR")"
case "$MODELS_DIR/" in
    "$ROOT"/*)
        if ! git -C "$ROOT" check-ignore -q "$MODELS_DIR" 2>/dev/null; then
            echo "FATAL: $MODELS_DIR is inside this repository and not git-ignored." >&2
            echo "       Model weights must never be committable here; use private/generative/.models." >&2
            exit 1
        fi
        ;;
esac
mkdir -p "$MODELS_DIR"

missing=()
for model in "${TTS_MODELS[@]}"; do
    compgen -G "$MODELS_DIR/hub/models--${model//\//--}/snapshots/*/config.json" >/dev/null ||
        missing+=("$model")
done
HF_ENV=()
if [ "${#missing[@]}" -eq 0 ]; then
    [ -n "${HF_HUB_OFFLINE+x}" ] || HF_ENV+=(-e HF_HUB_OFFLINE=1)
    echo "tts models: $MODELS_DIR -> /models (all ${#TTS_MODELS[@]} present, offline)" >&2
else
    echo "tts models: $MODELS_DIR -> /models (missing: ${missing[*]}; the hub downloads them)" >&2
fi
[ -n "${HF_HUB_DISABLE_XET+x}" ] || HF_ENV+=(-e HF_HUB_DISABLE_XET=1)

docker image inspect "$IMAGE" >/dev/null 2>&1 || {
    echo "building $IMAGE (the Dockerfile, generative-pyproject.toml or tts-lock.txt changed; several GB)" >&2
    docker build -t "$IMAGE" -t rediacc/tts:local "$CONTEXT"
}

# Only vars that are actually set are forwarded, so an unset knob stays unset inside
# rather than becoming an empty string that shadows a default. HF_HOME is not forwarded:
# inside the container it is the mount point. The models directory is a host path and
# means nothing inside. MEDIA_GPU_HELD is a holder's GPU budget handed to its children
# (gpu_lock.py, NESTING): a caller already holding the tokens runs the container inside them,
# where a nested request would otherwise queue behind a partial waiter and deadlock.
ENV_FWD=()
while IFS= read -r name; do
    ENV_FWD+=(-e "$name")
done < <(compgen -e | grep -E '^(PYTHONPATH$|MEDIA_GPU_HELD$|MEDIA_TTS_|QWEN_|VOXCPM_|HF_)' |
    grep -vE '^(HF_HOME|MEDIA_TTS_MODELS_DIR)$' || true)

# cwd inside the container mirrors the caller's cwd when it lives under the mounted
# tree; anything else falls back to the repo root.
case "$PWD" in
    "$ROOT" | "$ROOT"/*) WORKDIR="$PWD" ;;
    *) WORKDIR="$ROOT" ;;
esac

exec docker run --rm --gpus all --ipc=host \
    --sysctl net.ipv6.conf.all.disable_ipv6=1 \
    -u "$(id -u):$(id -g)" \
    -e HOME=/tmp \
    -e HF_HOME=/models \
    "${HF_ENV[@]}" \
    "${ENV_FWD[@]}" \
    -e MEDIA_GPU_LOCK_FILE=/gpulock/rediacc-gpu.lock \
    -v "$LOCK_DIR":/gpulock \
    -v "$MODELS_DIR":/models \
    -v "$ROOT":"$ROOT" \
    -w "$WORKDIR" \
    "$IMAGE" \
    "$@"
