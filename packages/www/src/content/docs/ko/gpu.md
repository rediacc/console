---
title: "GPU"
description: "CDI 디바이스 권한 부여로 리포지터리에 GPU 접근을 줍니다. 머신의 GPU 나열, 디바이스 부여와 회수, 카드 독점 예약, WSL에서 실행."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: ko
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

리포지터리는 **디바이스 권한 부여**를 통해서만 GPU에 닿습니다. 머신은 자신의 GPU를 이름 있는 디바이스로 게시하고, 운영자는 리포지터리가 쓸 수 있는 이름을 부여합니다. 권한 부여가 없는 리포지터리는 GPU를 받지 못하며, [포크](/ko/docs/repositories)는 부모에게 권한이 있어도 권한 부여 없이 시작합니다.

디바이스 이름은 Docker 25 이상이 사용하는 Container Device Interface(CDI)를 따르며 `<vendor>/<class>=<device>` 형태입니다. 예: `nvidia.com/gpu=all`.

## 권한 부여가 동작하는 방식

각 리포지터리는 자체 Docker 데몬을 실행하며, 이 데몬은 컨테이너에 하드웨어를 연결하는 모든 방법을 거부하므로 `docker run`에 플래그를 줘도 GPU에 닿을 수 없습니다. 권한 부여가 유일한 문입니다.

- 권한 부여는 정확히 디바이스 하나를 지정합니다. `nvidia.com/gpu=all`은 그 이름을 허용하며 `nvidia.com/gpu=0`은 허용하지 않습니다.
- 다음 Docker 요청부터 데몬 재시작 없이 적용됩니다.
- 철자가 틀린 이름은 권한 부여를 기록할 때 거부됩니다.
- 포크와 복사본은 각자 권한 부여가 필요합니다.

## 머신 설정

`rdc machine setup <machine>`은 머신의 GPU를 감지합니다. NVIDIA GPU가 있으면 설정은 NVIDIA Container Toolkit도 설치하고 그 디바이스를 게시하며, 드라이버 변경을 따르도록 설정할 때마다 갱신합니다.

디바이스 이름:

- NVIDIA: `nvidia.com/gpu=all`과 카드마다 하나의 이름.
- 호스트에 벤더 소프트웨어가 없는 모든 렌더 노드: `rediacc.io/dri=renderD128`.
- AMD: 카드마다 `rediacc.io/amd=gpu0`, 또는 `all`. AMD 컴퓨팅에는 컨테이너 이미지 안에 ROCm 라이브러리가 필요합니다.

## 나열, 부여, 회수

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list`는 각 GPU를 이름, 드라이버 버전, 메모리, 플랫폼(네이티브 또는 WSL), 부여할 수 있는 모든 디바이스 이름, 각각을 쥐고 있는 리포지터리와 함께 보여 줍니다. 전체 목록은 `-o json`을 추가하세요. `grant`와 `revoke`는 `--device` 값을 달리해 반복할 수 있습니다.

부여한 뒤에는 그 리포지터리에서 `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`이 동작합니다. 권한 부여가 없으면 거부되며 메시지가 없는 권한 부여를 알려 줍니다. 회수된 디바이스는 이미 그것을 쥔 컨테이너가 재시작할 때까지 그대로 남습니다.

## 독점 권한 부여

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

독점 권한 부여는 디바이스를 리포지터리 하나를 위해 예약합니다. 다른 리포지터리가 그 이름을 쥐고 있으면 거부되고, 유지되는 동안 그 이름에 대한 이후의 권한 부여가 거부됩니다. 스케줄러가 아니라 예약이므로, 권한이 부여된 리포지터리 안의 컨테이너끼리는 여전히 카드를 공유합니다.

## Rediaccfile의 호스트 도구

`up()`이나 `down()`에서 호출하는 `nvidia-smi` 같은 호스트 도구는 같은 권한 부여를 사용합니다. 없으면 도구는 디바이스가 없다며 실패하고 저널이 부여 명령을 알려 줍니다. 디바이스 이상이 필요한 도구는 경로 권한 부여가 필요합니다. [권한](/ko/docs/services-privileges)을 참고하세요.

## 계속 거부되는 표기

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, 원시 `/dev/dri`나 `/dev/kfd` 디바이스, `/dev` 아래의 바인드, 디바이스 cgroup 규칙은 권한 부여 여부와 상관없이 모두 거부됩니다. 대신 CDI 이름을 사용하세요(`--device nvidia.com/gpu=all`, compose의 `devices:`, 또는 `rediacc.io/dri=renderD128`). `video`나 `render`를 쓰는 `group_add`는 받아들여지지만 아무것도 부여하지 않습니다.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2에서는 Windows 드라이버가 GPU를 제공합니다. 머신은 플랫폼을 `wsl`로 보고하며, 설정은 NVIDIA 디바이스를 WSL 형태로 게시합니다. Windows의 드라이버 업데이트는 다음에 `rdc machine setup`을 실행할 때 반영됩니다. 부여, 나열, 회수는 네이티브 머신과 같게 동작합니다.

## 관련 문서

- [권한과 capability](/ko/docs/services-privileges)
- [서비스](/ko/docs/services)
- [리포지터리](/ko/docs/repositories)
