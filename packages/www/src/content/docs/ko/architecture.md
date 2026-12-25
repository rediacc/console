---
title: 아키텍처
description: "Rediacc가 각 리포지터리에 제공하는 것: CLI와 서버 에이전트, 리포지터리별로 격리된 Docker 데몬과 암호화, 구성이 있는 위치"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: ko
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 아키텍처

Rediacc는 SSH로 통신하는 두 부분으로 이루어집니다. 운영자의 워크스테이션에서 실행되는 `rdc` CLI와 각 서버에서 실행되는 Rediacc 에이전트입니다. 이 페이지는 둘이 일을 나누는 방식, 각 리포지터리가 받는 격리, 구성이 있는 위치를 다룹니다.

## 전체 스택

트래픽은 인터넷에서 리버스 프록시를 거쳐 서버의 리포지터리로 흐릅니다. 각 리포지터리는 그 자체로 격리된 단위입니다.

- **자체 Docker 데몬.** 컨테이너, 이미지, 네트워크, 볼륨은 하나의 리포지터리에 속합니다.
- **자체 사설 네트워크 대역.** 각 서비스는 고유한 주소를 받으며, 서로 다른 리포지터리의 컨테이너는 서로에게 접근할 수 없습니다.
- **자체 암호화 키.** 리포지터리는 저장 시 암호화되며, 키는 고객의 구성에 보관됩니다.

리버스 프록시(Traefik)는 모든 리포지터리에서 실행 중인 컨테이너를 찾아 공개 트래픽을 라우팅하므로 프록시를 직접 구성할 필요가 없습니다. [네트워킹](/en/docs/networking)을 참고하세요.

## 두 도구

- **rdc**는 macOS, Linux, Windows에서 실행됩니다. 로컬 구성을 읽고, SSH로 서버에 연결하고, Rediacc 에이전트를 제어합니다.
- **Rediacc 에이전트**는 서버에서 root 권한으로 실행됩니다. 암호화된 리포지터리와 그 Docker 데몬, 서비스 오케스트레이션, 리버스 프록시를 관리합니다. `rdc`가 에이전트를 설치하고 최신 상태로 유지합니다.

모든 `rdc` 명령은 SSH로 작업을 수행하므로 직접 SSH로 접속할 필요가 없습니다. 두 부분에 대한 경험칙은 [CLI와 서버 에이전트](/en/docs/cli-and-server-agent)를 참고하세요. 로컬 테스트 클러스터는 [실험적 VM](/en/docs/experimental-vms)을 참고하세요.

## rediacc 사용자

`rdc machine setup`은 리포지터리 파일을 소유하고 Rediaccfile 함수를 실행하는 시스템 사용자 `rediacc`를 만듭니다. 이 사용자로 로그인하는 사람은 없습니다. `rdc`는 구성된 SSH 사용자(예: `deploy`)로 연결하고, 리포지터리 작업은 `rediacc`로 실행됩니다.

1. SSH 사용자에게는 `sudo` 권한이 필요합니다.
2. 어떤 SSH 사용자가 관리하든 모든 리포지터리 데이터는 `rediacc`가 소유합니다.
3. Rediaccfile의 `up()`과 `down()`은 `rediacc`로 실행됩니다.

## Docker 격리

리포지터리가 시작되면 전용 Docker 데몬을 받습니다.

- 서로 다른 리포지터리의 컨테이너는 서로를 볼 수 없습니다.
- 각 리포지터리에는 자체 이미지 캐시, 네트워크, 볼륨이 있습니다.
- 호스트 자체의 Docker 데몬이 있다면 별도로 유지됩니다.

Rediaccfile 함수와 리포지터리 셸은 `DOCKER_HOST`가 이미 설정된 상태로 올바른 데몬에 자동으로 연결됩니다. 데몬의 데이터는 암호화된 리포지터리 안에 있으므로 호스트와 다른 리포지터리에서 격리됩니다.

`rdc term connect <repo>`로 리포지터리에 들어가는 AI 에이전트도 같은 격리를 받습니다. 그 리포지터리와 그 데몬 하나로 범위가 한정된 권한 없는 `rediacc` 세션입니다. 포크 우선 워크플로는 작업마다 자체 포크를 제공하므로, 에이전트는 그랜드(프로덕션) 리포지터리를 건드리지 않습니다. [AI 에이전트 안전과 가드레일](/en/docs/ai-agents-safety)을 참고하세요.

## 구성 구조

CLI의 모든 상태는 `~/.config/rediacc/` 아래의 `rediacc.json` 같은 JSON 파일 하나입니다. 기본 구성은 처음 사용할 때 만들어지고, `rdc config init <name>`은 이름 있는 구성을 만듭니다. 직접 SSH에는 외부 서비스가 필요 없습니다. 선택 사항인 [암호화된 구성 동기화](/en/docs/config-storage)는 같은 파일을 팀별로 저장합니다. 섹션과 안전한 편집은 [구성 구조](/en/docs/architecture-config)에 있습니다.

## 더 자세한 내용

- [스토리지와 암호화](/en/docs/architecture-storage): 암호화된 리포지터리, 스토리지 백엔드, Kubernetes 리포지터리
- [구성 구조](/en/docs/architecture-config): 구성 파일과 편집 방법

## 관련 문서

- [CLI와 서버 에이전트](/en/docs/cli-and-server-agent)
- [서버 레퍼런스](/en/docs/server-reference)
- [보안 모델](/en/docs/security-model)
