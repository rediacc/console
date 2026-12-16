# The narration image: VoxCPM2 + Qwen3-ASR on the GPU.
#
# THE ONLY IMAGE THAT GETS --gpus all. Splitting the three images is not tidiness: the
# render and web images carry no CUDA and no model weights, so they stay small and rebuild
# fast, and exactly one image needs the card.
#
# WHY nvidia/cuda AND NOT python:slim. Measured 2026-08-27: in python:3.14-slim,
# /usr/lib64/libcuda.so.1 would not load and the probe had to fall through to
# /usr/lib/wsl/drivers/.../libcuda.so.1.1, because Debian's linker path is
# /usr/lib/x86_64-linux-gnu and nothing puts /usr/lib64 on it. The CUDA base sets
# LD_LIBRARY_PATH correctly and removes a class of "works on the host, not in the box".
#
# GPU ACCESS IS ALREADY PROVEN ON THIS HOST WITH ZERO CONFIGURATION. Docker Desktop's WSL
# integration injects /dev/dxg, libcuda, libnvidia-ml and nvidia-smi as read-only mounts;
# nvidia-container-toolkit is NOT installed and NOT needed. Free VRAM inside a container
# measured identical to the host at 11243 of 12287 MiB.
#
# THE GPU LEASE DOES NOT CROSS THIS BOUNDARY BY DEFAULT, AND THAT IS A CORRECTNESS TRAP.
# tutorial_tts/gpu_lock.py:45 defaults to /var/tmp/rediacc-gpu/rediacc-gpu.lock, inside the container's own filesystem,
# so a container and the host, or two containers, each take their OWN lease and both load
# VoxCPM. Two VoxCPM jobs do not degrade, they OOM. The runner MUST bind-mount a shared
# lock path and set MEDIA_GPU_LOCK_FILE to it. See .ci/media/tools/run-in-tts.sh.
ARG CUDA_TAG=13.5.1-runtime-ubuntu24.04
FROM nvidia/cuda:${CUDA_TAG}

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-dev build-essential \
      ffmpeg sox libsndfile1 ca-certificates git \
    && rm -rf /var/lib/apt/lists/*

# The venv package name must MATCH the interpreter version. The generic python3-venv
# metapackage pulls the distro default, which is the wrong one whenever python3 is newer,
# and the symptom is "ensurepip is not available" much later, inside python3 -m venv.
RUN set -eu; \
    v="$(python3 -c 'import sys;print(f"{sys.version_info[0]}.{sys.version_info[1]}")')"; \
    apt-get update && apt-get install -y --no-install-recommends "python${v}-venv" || true; \
    rm -rf /var/lib/apt/lists/*; \
    python3 -c 'import ensurepip' || { echo "FATAL: ensurepip unavailable, venv creation would fail"; exit 1; }

# THE PYTHON DEPS ARE BAKED, AND THAT IS THE POINT.
#
# The first cut of this image installed no Python packages, on the theory that the repo's
# own venv at private/generative/.venv would be bind-mounted in with the workspace. That
# does not work and the reason is worth stating: a venv is not portable. Its shebangs are
# ABSOLUTE (`#!/home/developer/console/private/generative/.venv/bin/python3`), it is built
# against the HOST's glibc and Python minor version, and this base ships neither. Proven
# 2026-08-27: `python3 -c "import torch"` inside the container raised ModuleNotFoundError
# while the same venv worked on the host.
#
# So the image owns its interpreter and its dependencies, and the bind-mounted workspace
# supplies only SOURCE. That is what makes the container the unit of portability rather
# than a GPU-capable shell that still needs the host to be correct.
ENV VIRTUAL_ENV=/opt/venv PATH=/opt/venv/bin:$PATH
RUN python3 -m venv "$VIRTUAL_ENV" && pip install --no-cache-dir "pip==26.3.1"

# THE STACK IS A LOCK, INSTALLED WITHOUT RESOLVING. tts-lock.txt is the exact package set
# of the image the English batch narrates with (its header says where every version comes
# from and why a resolve, even a constrained one, cannot produce it). --no-deps makes the
# install a copy of that list: no backtracking, and no version that was not in it.
#
# The project itself goes in last, also --no-deps, and then its OWN requirements (the
# base list and the [tts] extra) are checked against what got installed, so a pyproject
# pin that drifts from the lock fails the build instead of passing unnoticed. qwen-tts is
# in the lock (0.1.1, the legacy engine); installing it in a second resolve is what used to
# drag transformers to 4.57.3.
COPY tts-lock.txt /tmp/tts-lock.txt
COPY generative-pyproject.toml /tmp/gen/pyproject.toml
RUN mkdir -p /tmp/gen/src/tutorial_tts && touch /tmp/gen/src/tutorial_tts/__init__.py \
    && pip install --no-cache-dir --no-deps -r /tmp/tts-lock.txt \
    && pip install --no-cache-dir --no-deps "/tmp/gen" \
    && python3 -c "import importlib.metadata as m; from packaging.requirements import Requirement; reqs = [Requirement(r) for r in m.requires('rediacc-generative')]; bad = [f'{r} (installed {m.version(r.name)})' for r in reqs if (r.marker is None or r.marker.evaluate({'extra': 'tts'})) and not r.specifier.contains(m.version(r.name), prereleases=True)]; assert not bad, bad; print('pyproject [tts] agrees with tts-lock.txt')" \
    && rm -rf /tmp/gen /tmp/tts-lock.txt \
    && (pip check || true)

# English narrates on Ming-3.0-tts (UK_Charlotte). Its runtime is a git repository, not a
# package, so the pin is the commit; transformers stays 4.57.6 (qwen_asr needs it in the
# same process) and the engine's patch_full_decode_mask covers the decode-mask difference.
ARG MING_TTS_COMMIT=c88c023ea6ccc08fd1e7a1d289cb6246c21deff1
RUN git clone https://github.com/inclusionAI/Ming-3.0-tts.git /opt/ming-tts \
    && git -C /opt/ming-tts checkout --detach "$MING_TTS_COMMIT" && rm -rf /opt/ming-tts/.git

# Fail the BUILD if the stack cannot import, rather than discovering it mid-narration.
# The full set the bridge needs, not just torch: qwen_asr backs caption alignment,
# qwen_tts backs the legacy engine, soundfile backs every wav write. Each was verified
# importable in the working host venv on 2026-08-27, so a failure here is an image
# defect, not a moving target. torch.cuda is NOT probed here: a build has no GPU. That
# check belongs at run time.
RUN python3 -c "import torch, voxcpm, qwen_asr, qwen_tts, soundfile; from qwen_asr import Qwen3ASRModel; import importlib.metadata as m; assert int(m.version('voxcpm').split('.')[0]) == 2, m.version('voxcpm'); print('torch', torch.__version__, 'voxcpm', m.version('voxcpm'), 'transformers', m.version('transformers'), 'tts stack ok')" \
    && python3 -c "import sys; sys.path.insert(0, '/opt/ming-tts'); import ming_tts, pynini, x_transformers, diffusers; from audio_tokenizer.istft import ISTFTHead" \
    && command -v ffmpeg && command -v ffprobe && command -v sox

# Model weights are NOT baked. openbmb/VoxCPM2, inclusionAI/Ming-3.0-tts-0.5B,
# Qwen/Qwen3-ASR-1.7B and Qwen/Qwen3-ForcedAligner-0.6B (~13 GB) live in a host directory that the launcher
# bind-mounts at HF_HOME (private/generative/.models by default), so the image stays
# rebuildable and the weights survive an image bump.
#
# Mode 1777 keeps /models writable for the CALLING uid the runner starts the container as,
# should it ever be used without a mount.
RUN install -d -m 1777 /models
ENV HF_HOME=/models
WORKDIR /work
