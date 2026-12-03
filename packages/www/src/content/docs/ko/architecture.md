---
title: 아키텍처
description: "Rediacc가 동작하는 방식: rdc와 renet의 분리, 리포지토리별로 격리된 Docker 데몬, 상태가 있는 위치"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: ko
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 아키텍처

Rediacc는 SSH로 통신하는 두 도구입니다. 운영자의 워크스테이션에서 실행되는 `rdc`와 각 서버에서 실행되는 `renet`입니다. 이 페이지는 둘이 일을 나누는 방식, 리포지토리가 격리되는 방식, 구성이 있는 위치를 다룹니다.

## 전체 스택

트래픽은 인터넷에서 리버스 프록시를 거쳐 격리된 Docker 데몬으로 흐르며, 각 데몬은 암호화된 스토리지가 뒷받침합니다.

![Full Stack Architecture](/img/arch-full-stack.svg)

각 리포지토리는 자체 Docker 데몬, 루프백 IP 서브넷(/26, 주소 64개), LUKS로 암호화된 BTRFS 볼륨을 받습니다. 라우트 서버는 모든 데몬에서 실행 중인 컨테이너를 찾아 Traefik에 라우팅을 공급합니다.

## 두 도구

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc**는 macOS, Linux, Windows에서 실행됩니다. 로컬 구성을 읽고, SSH로 서버에 연결하고, renet을 호출합니다.
- **renet**은 서버에서 root 권한으로 실행됩니다. 암호화된 디스크 이미지, Docker 데몬, 서비스 오케스트레이션, 리버스 프록시를 관리합니다.

모든 `rdc` 명령은 서버에서 renet을 실행하는 SSH 호출이 되므로 직접 SSH로 접속할 필요가 없습니다. 어느 도구를 쓸지에 대한 경험칙은 [rdc와 renet 비교](/en/docs/rdc-vs-renet)를 참고하세요. 로컬 테스트 클러스터는 [실험적 VM](/en/docs/experimental-vms)을 참고하세요.

## rediacc 사용자

`rdc machine setup`은 리포지토리 파일을 소유하고 Rediaccfile 함수를 실행하는 시스템 사용자 `rediacc`(UID 7111, 셸 `/sbin/nologin`)를 만듭니다. 이 사용자로 로그인하는 사람은 없습니다. `rdc`는 구성된 SSH 사용자(예: `deploy`)로 연결하고, renet은 `sudo`를 통해 `rediacc`로 리포지토리 작업을 실행합니다.

1. SSH 사용자에게는 `sudo` 권한이 필요합니다.
2. 어떤 SSH 사용자가 관리하든 모든 리포지토리 데이터는 `rediacc`가 소유합니다.
3. Rediaccfile의 `up()`과 `down()`은 `rediacc`로 실행됩니다.

## Docker 격리

리포지토리가 마운트되면 renet은 리포지토리의 네트워크 ID로 이름 붙인 자체 소켓을 가진 전용 Docker 데몬을 시작합니다.

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- 서로 다른 리포지토리의 컨테이너는 서로를 볼 수 없습니다.
- 각 리포지토리에는 자체 이미지 캐시, 네트워크, 볼륨이 있습니다.
- 호스트 자체의 Docker 데몬이 있다면 별도로 유지됩니다.

Rediaccfile 함수에는 `DOCKER_HOST`가 올바른 소켓으로 자동 설정됩니다. 데몬의 데이터는 리포지토리의 암호화된 마운트 안에 있으므로 호스트와 다른 리포지토리에서 격리됩니다.

`rdc term connect <repo>`로 리포지토리에 들어가는 AI 에이전트도 같은 격리를 받습니다. 그 데몬 하나로 범위가 한정된, 자체 마운트 네임스페이스의 권한 없는 `rediacc` 세션입니다. 포크 우선 워크플로는 작업마다 쓰기 시 복사 포크를 더하므로, 에이전트는 그랜드(프로덕션) 리포지토리를 건드리지 않습니다. [AI 에이전트 안전과 가드레일](/en/docs/ai-agents-safety)을 참고하세요.

## 구성 구조

CLI의 모든 상태는 `~/.config/rediacc/` 아래의 `rediacc.json` 같은 JSON 파일 하나입니다. 기본 구성은 처음 사용할 때 만들어지고, `rdc config init <name>`은 이름 있는 구성을 만듭니다. 직접 SSH에는 외부 서비스가 필요 없습니다. 선택 사항인 [암호화된 구성 동기화](/en/docs/config-storage)는 같은 파일을 팀별로 저장합니다. 필드, 영역, 안전한 편집은 [구성 구조](/en/docs/architecture-config)에 있습니다.

## 더 자세한 내용

- [스토리지와 암호화](/en/docs/architecture-storage): LUKS 리포지토리, 스토리지 백엔드, Kubernetes 리포지토리
- [구성 구조](/en/docs/architecture-config): 구성 파일과 편집 방법

## 관련 문서

- [rdc와 renet 비교](/en/docs/rdc-vs-renet)
- [서버 레퍼런스](/en/docs/server-reference)
- [보안 모델](/en/docs/security-model)
