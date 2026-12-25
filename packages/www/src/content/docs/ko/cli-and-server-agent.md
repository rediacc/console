---
title: "CLI와 서버 에이전트"
description: "워크스테이션에서 실행되는 것, 서버에서 실행되는 것, 그리고 일상 작업에 rdc만 있으면 되는 이유를 설명합니다."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: ko
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# CLI와 서버 에이전트

Rediacc는 두 부분으로 이루어집니다. `rdc` CLI는 워크스테이션에서 실행되고, Rediacc 에이전트는 각 서버에서 실행됩니다. 직접 설치하는 것은 `rdc`뿐입니다. 모든 작업은 `rdc`에서 시작합니다.

| | rdc | Rediacc 에이전트 |
|---|-----|-------|
| **실행 위치** | 워크스테이션 | 각 서버 |
| **연결 방식** | SSH | `rdc`로부터 작업을 받음 |
| **사용 대상** | 모든 사용자 | `rdc`가 구동하며 직접 조작할 것이 없음 |
| **설치** | 직접 설치 | `rdc`가 설치하고 최신 상태로 유지 |

> 일상 작업은 모두 `rdc`에서 이루어집니다.

## 함께 작동하는 방식

각 `rdc` 명령은 워크스테이션에서 전체 작업을 수행합니다.

1. 로컬 config(`~/.config/rediacc/rediacc.json`)를 읽습니다.
2. SSH를 통해 서버에 연결합니다.
3. 더 새로운 버전이 필요하면 서버의 Rediacc 에이전트를 업데이트합니다.
4. 서버에서 작업을 실행합니다.
5. 결과를 터미널로 반환합니다.

수동 SSH 세션이나 서버 측 설치 단계는 워크플로에 포함되지 않습니다.

## 일반 작업에는 `rdc` 사용

모든 일반 작업은 워크스테이션의 `rdc`를 통해 수행합니다.

```bash
# 새 서버 설정
rdc machine setup server-1

# 리포지터리 생성 및 시작
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# 리포지터리 중지
rdc repo down my-app

# 머신 상태 확인
rdc machine health server-1
```

전체 안내는 [빠른 시작](/ko/docs/quick-start)을 참조하세요.

서버의 대화형 셸이 필요하면 `rdc term connect server-1`로 열 수 있습니다. 워크스테이션이 연결할 수 없을 때의 긴급 복구처럼 서버에서 직접 작업하기 위한 소수의 명령은 [서버 참조](/ko/docs/server-reference)에 정리되어 있습니다. 이 명령들에는 루트 권한(`sudo`)이 필요합니다.

## 실험적: `rdc ops` (로컬 VM)

`rdc ops`는 워크스테이션에서 로컬 VM 클러스터를 관리합니다.

```bash
rdc ops setup              # 사전 요구 사항 설치 (KVM 또는 QEMU)
rdc ops up --basic         # 최소 클러스터 시작
rdc ops status             # VM 상태 확인
rdc ops ssh --vm-id 1  # 브리지 VM으로 SSH
rdc ops ssh --vm-id 1 -c hostname  # 브리지 VM에서 명령 실행
rdc ops down               # 클러스터 삭제
```

> 로컬 어댑터를 통해 동작합니다.

이 명령들은 SSH가 아닌 로컬에서 실행됩니다. 전체 문서는 [실험적 VM](/ko/docs/experimental-vms)을 참조하세요.

## Rediaccfile 참고 사항

`Rediaccfile`은 Rediacc 에이전트 명령인 `renet compose -- ...`로 서비스를 시작하고 중지합니다. Rediaccfile 함수는 에이전트가 이미 설치된 서버에서 실행되므로, 같은 파일이 모든 머신에서 동작합니다.

워크스테이션에서는 `rdc repo up` 및 `rdc repo down`으로 워크로드를 시작하고 중지합니다.
