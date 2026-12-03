---
title: "Hub 구성"
description: "레이블로 Hub 환경을 구성합니다: 라우트, 컨테이너 템플릿, 사용자별 Docker, 한도, 훅, 체크포인트, 임시 모드."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ko
sourceHash: "04a64f2a1b7f01d3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub 구성

Hub의 모든 동작은 Hub 서비스의 레이블로 설정합니다. 시크릿은 레이블이 아니라 `hub/.env`에 두어야 합니다. 설치는 [Hub](/en/docs/hub)를 참고하세요.

## 라우트

`rediacc.hub.route.<prefix>=<port>`는 `<prefix>.<domain>`을 사용자 컨테이너의 포트에 매핑합니다.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

각 접두사에는 Hub 포트를 가리키는 Traefik 라우터도 필요합니다.

## 컨테이너 템플릿

| 레이블 | 의미 | 기본값 |
|---|---|---|
| `rediacc.hub.image` | 컨테이너 이미지 | `--container-image` 플래그 |
| `rediacc.hub.command` | 시작 명령, `bash -c` 호환 | 없음 |
| `rediacc.hub.user` | 컨테이너 사용자, 비 root 권장 | `vscode` |
| `rediacc.hub.workspace` | 워크스페이스 마운트 지점 | `/workspace` |
| `rediacc.hub.shm_size` | 바이트 단위 공유 메모리 | 1GB |
| `rediacc.hub.docker` | `per-user`는 사용자마다 전용 Docker 데몬을 제공 | 없음 |

명령에서는 컨테이너의 루프백 IP로 `__SERVICE_IP__`(또는 `${SERVICE_IP}`)를 쓸 수 있습니다. `__` 형태는 compose가 먼저 확장하는 것을 막아 줍니다.

## 사용자별 Docker

`rediacc.hub.docker=per-user`를 쓰면 각 사용자는 컨테이너 안에서 `/var/run/docker.sock`으로 보이는 전용 `dockerd`를 갖습니다. 사용자는 권한 있는 컨테이너나 Docker-in-Docker 없이 `docker build`와 `docker run`을 실행하며, 다른 사용자의 컨테이너나 이미지는 볼 수 없습니다. 데이터 루트는 세션 사이에 유지되므로 캐시된 이미지는 유휴 체크포인트 뒤에도 남습니다.

## 한도

| 레이블 | 예 | 적용 대상 |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%`(2코어) | 컨테이너와 사용자의 데몬 |
| `rediacc.hub.limits.memory` | `8G` | 컨테이너와 사용자의 데몬 |

## 여러 템플릿

사용자는 `https://code.example.com/_hub/login?template=python`으로 로그인할 때 템플릿을 고릅니다. 이후 로그인에서 템플릿을 바꾸면 컨테이너가 다시 만들어집니다. 템플릿은 `rediacc.hub.templates.<name>.<field>`로 정의하며 필드는 `image`, `command`, `user`입니다. `rediacc.hub.template`은 기본값을 지정합니다.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

단순한 `rediacc.hub.image`와 `rediacc.hub.command` 레이블은 암묵적인 기본 템플릿을 정의합니다.

## 수명 주기 훅

훅은 컨테이너 안에서 컨테이너 사용자로 실행됩니다.

| 레이블 | 실행 시점 |
|---|---|
| `rediacc.hub.hook.on_create` | 컨테이너가 처음 만들어진 뒤 |
| `rediacc.hub.hook.checkpoint.pre_dump` | 체크포인트 전. 체크포인트할 수 없는 프로세스(X 서버, dbus)를 멈추기 위함 |
| `rediacc.hub.hook.checkpoint.post_restore` | 복원 후. 그 프로세스를 다시 시작하기 위함 |

## 체크포인트와 유휴 제한 시간

Hub를 `--checkpoint`와 0이 아닌 `--idle-timeout`으로 시작하세요. 그러면 유휴 컨테이너가 체크포인트되고 사용자의 데몬이 멈춥니다. 다음 로그인에서는 열려 있던 파일, 프로세스, 터미널 세션이 몇 초 만에 복원됩니다. 한 사용자에 대해 체크포인트가 연속 세 번 실패하면 Hub는 그 사용자의 컨테이너를 멈추고 다시 만드는 방식으로 돌아갑니다. `--idle-timeout=0`은 컨테이너를 무기한 실행합니다.

## 임시 모드

`rediacc.hub.mode=ephemeral`은 데모, 교육, CI를 위해 로그인할 때마다 깨끗한 환경을 제공합니다. 워크스페이스는 RAM 기반이며 컨테이너는 중지될 때 제거됩니다. 기본값인 `persistent`는 워크스페이스를 유지합니다.

## 관련 문서

- [Hub](/en/docs/hub)
- [Hub OAuth](/en/docs/hub-oauth)
- [Hub 운영](/en/docs/hub-operations)
