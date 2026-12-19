#!/bin/bash
# The private/growth side of the media pipelines: one wrapper that cannot get the
# working directory or the environment wrong.
#
# WHERE THIS CAME FROM. It is media.sh, moved (W10, first as the teaser script of this folder,
# renamed when the growth pipeline dropped its teaser step and the `teaser` verb went with it).
# media.sh is a top-level script rather than a library, so it could only ever be run,
# never called; putting the operations here as functions is what lets media-entry.sh
# expose them alongside the tutorial verbs, and what lets a gate test drive them with
# python3, uv and ffmpeg absent. media.sh keeps none of this prose: it is three lines that
# exec into media-entry.sh, so this is the only copy and there is nothing left for it to
# fork from. .ci/rediacc_ci/tests/gates/test_gate_media_args.py checks both halves
# separately: this module must be the SOLE definition of `die` and `growth_env`, and every
# incident sentence must still be present here word for word and absent there.
#
# WHY THIS EXISTS. Every pipeline must run with cwd = private/growth and THE growth
# environment (private/growth/pyproject.toml + uv.lock -> private/growth/.venv; the
# per-pipeline <pipeline>/.venv directories are no longer read). `run.sh` does that for a
# full pipeline invocation, but there is no wrapper for driving a SINGLE step, so doing
# that by hand means retyping the setup. On 2026-08-28 a session ran a step rebuild from
# `video_pipeline/` instead of `private/growth/`, which made config resolve
# `packages/www/...` to a path that does not exist:
#     FileNotFoundError: .../private/growth/packages/www/src/config/persona-pages.ts
# The sentinels had ALREADY been deleted by then, so the tree was left mid-operation with
# no way back except completing the rebuild. A wrapper that cannot get the directory
# wrong removes that whole class.
#
# SOURCED, NEVER EXECUTED. GROWTH is resolved from ROOT_DIR at source time and can be
# overridden by the caller's environment, which is the seam the gate test uses to point
# it at a fixture tree instead of a real checkout.

GROWTH="${GROWTH:-$ROOT_DIR/private/growth}"

die() {
    printf '%s\n' "$*" >&2
    exit 1
}

# growth_env -- set GROWTH_PY to the command prefix that runs the growth environment's
# python. The same resolution as private/growth/pipeline_common/env.sh: `uv run --frozen`
# when uv is on PATH (uses the lock as written and installs anything it names that is
# missing), else the already-synced env's own python, else die with the fix.
#
# AN ARRAY IN THE CALLER'S SCOPE, NOT A PRINTED VALUE. `die` inside a command substitution
# exits only the SUBSHELL, so `x=$(growth_env)` would need its own `|| exit 1` at every
# call site to stop; the predecessor (`venv_for`) needed exactly that, and shellcheck SC2155
# caught an inline export that swallowed it. Called directly, `die` stops the caller.
growth_env() {
    if command -v uv >/dev/null 2>&1; then
        GROWTH_PY=(uv run --frozen --project "$GROWTH" python)
        return 0
    fi
    local py="$GROWTH/.venv/bin/python"
    [ -x "$py" ] || die "no growth environment (no uv on PATH, and no $py); run: cd $GROWTH && uv sync --frozen --all-extras"
    GROWTH_PY=("$py")
}

# `./media.sh run <pipeline> [args...]` -- a normal pipeline invocation.
growth_run() {
    local pipeline="${1:-}"
    shift || true
    [ -n "$pipeline" ] || die "usage: ./media.sh run <pipeline> [args...]"
    [ -d "$GROWTH/$pipeline" ] || die "no such pipeline: $pipeline"
    growth_env
    # `|| exit 1` is not a style edit. This is a sourced LIBRARY, and a library cannot
    # assume its caller set -e -- without the guard, a cd that failed would fall through
    # to the exec and run the pipeline from whatever directory happened to be current,
    # which is precisely the failure this wrapper exists to make impossible.
    cd "$GROWTH" || exit 1 # THE point of this wrapper
    exec "${GROWTH_PY[@]}" "$GROWTH/$pipeline/main.py" "$@"
}

# `./media.sh luma <mp4>` -- measure a rendered file (light is meanY ~210).
growth_luma() {
    mp4="${1:-}"
    [ -f "$mp4" ] || die "usage: ./media.sh luma <mp4>"
    ffmpeg -nostdin -v error -i "$mp4" \
        -vf "fps=1/3,scale=192:-1,signalstats,metadata=print:file=-" -f null - 2>/dev/null |
        sed -n 's/.*lavfi\.signalstats\.YAVG=//p' |
        awk '{n++; s+=$1; if($1<64)d++} END{if(!n){print "no frames"; exit 1}
             printf "frames=%d meanY=%.1f pct_dark=%.1f\n", n, s/n, 100*d/n}'
}

# The usage text media.sh prints for an unknown verb, kept here so the two entry points
# cannot describe the same operations differently.
growth_usage() {
    cat >&2 <<'USAGE'
media.sh - one entry point for the pipelines under private/growth.

It exists so the working directory and environment cannot be wrong. Every pipeline must
run with cwd = private/growth and the one growth environment (uv run --frozen); getting
that wrong resolves config paths against the wrong root and fails deep inside a step.

  ./media.sh run <pipeline> [args...]   a normal pipeline invocation
  ./media.sh luma <mp4>                 measure luminance (light is meanY about 210,
                                        the pre-palette artifacts measure 30 to 50)
USAGE
}
