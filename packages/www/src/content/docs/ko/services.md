---
title: 서비스
description: Rediaccfile로 컨테이너 서비스를 배포하고 관리합니다. 시작, 중지, 일괄 작업, 모든 서비스가 따르는 compose 규칙.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: ko
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 서비스

서비스는 리포지터리가 실행하는 컨테이너입니다. 리포지터리 안의 Bash 스크립트인 **Rediaccfile**이 컨테이너가 시작되고 멈추는 방식을 정의하며, 머신의 Rediacc 에이전트 명령인 `renet compose`가 리포지터리 자체의 Docker 데몬에서 이를 실행합니다.

## Rediaccfile

Rediaccfile의 이름은 `Rediaccfile` 또는 `rediaccfile`이며 리포지터리 루트나 첫 번째 수준의 하위 디렉터리에 둡니다. 숨김 디렉터리는 건너뜁니다. 파일은 source되므로 그 안의 함수들은 셸 하나를 공유하며 내보낸 환경을 볼 수 있습니다.

| 함수 | 실행 시점 | 실패 시 |
|---|---|---|
| `up()` | 리포지터리가 시작될 때 | 루트에서의 실패는 모든 것을 멈춥니다. 하위 디렉터리의 실패는 기록되고 나머지는 계속됩니다 |
| `down()` | 리포지터리가 멈출 때 | 최선 노력: 모든 Rediaccfile을 시도합니다 |
| `health()` | 상태 점검이 실행될 때 | 종료 `0` 정상, `1` 경고, `2` 오류, `75` 아직 워밍업 중 |
| `repair()` | `rdc repo repair` | 자신의 `health()`가 보고한 것을 고칩니다 |

모든 함수는 선택 사항입니다. 최소 파일:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`docker compose` 대신 `renet compose --`를 사용하세요. 호스트 네트워킹을 적용하고, IP를 할당하고, 프록시에 필요한 레이블을 추가하며, 평범한 `docker compose`는 거부됩니다. `sudo docker`는 사용하지 마세요. `sudo`가 `DOCKER_HOST`를 지우므로 Rediacc가 이를 차단합니다.

### 순서와 구성

`up`은 루트를 먼저, 그다음 하위 디렉터리를 A부터 Z 순으로 실행합니다. `down`은 하위 디렉터리를 Z부터 A 순으로, 그다음 루트를 실행합니다. 독립된 서비스 그룹은 각각 자체 Rediaccfile과 compose 파일이 있는 하위 디렉터리를 갖습니다.

### 환경

| 변수 | 설명 |
|---|---|
| `REDIACC_WORKING_DIR` | 리포지터리의 마운트 경로 |
| `REDIACC_REPOSITORY` | 리포지터리 GUID |
| `REDIACC_NETWORK_ID` | 리포지터리의 격리된 환경 식별자 |
| `DOCKER_HOST` | 리포지터리 자체의 Docker 데몬 |
| `{SERVICE}_IP` | `POSTGRES_IP`처럼 각 서비스의 주소 |

상태, 복구, 제한 시간, 종료 동작은 [Rediaccfile 수명 주기](/ko/docs/services-lifecycle)에 있습니다.

## 시작과 중지

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up`은 필요하면 리포지터리를 마운트하고, Docker 데몬을 시작하고, compose 파일에서 서비스 맵을 생성하고, 모든 Rediaccfile의 `up()`을 실행합니다. 이후 출력은 각 서비스의 프록시 라우트를 나열하며, 사용자 정의 도메인은 기본 URL로 나타납니다.

| 플래그 | 적용 대상 | 설명 |
|---|---|---|
| `--no-start` | `up` | `up()`을 실행하지 않고 마운트와 준비만 |
| `--no-wait` | `up` | 컨테이너가 시작되면 반환. 상태 점검은 백그라운드에서 끝남 |
| `--unmount` | `down` | Docker 데몬도 멈추고 리포지터리를 언마운트 |
| `--skip-router-restart` | 둘 다 | 프록시 라우트를 새로 고치지 않음 |

`up()` 뒤에 각 HTTP 서비스는 연결을 받을 때까지 탐색되므로, 첫 요청이 프록시 502를 만나지 않습니다. 탐색은 15초 뒤에 포기하며 `--no-wait`는 이를 건너뜁니다.

## 일괄 작업

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all`은 포크도 중지합니다. `up --all`은 `--include-forks`를 줄 때만 포크를 시작하며, 제외한 포크는 각각의 이름을 시작하는 명령과 함께 알려 줍니다.

| 플래그 | 설명 |
|---|---|
| `--include-forks` | `up` 전용: 포크도 시작 |
| `--dry-run` | 일어날 일을 표시 |
| `--parallel` | `up` 전용: 작업을 병렬로 실행 |
| `--concurrency <n>` | `up` 전용: 최대 동시 작업 수(기본값 3) |

## compose의 시크릿

포크가 물려받으므로 실제 자격 증명은 리포지터리의 compose 파일과 `.env` 파일에 두지 마세요. [리포지터리 시크릿](/ko/docs/repositories-secrets)은 배포할 때 주입되며 포크로 복사되지 않습니다.

## 관련 문서

- [Rediaccfile 수명 주기](/ko/docs/services-lifecycle): 상태, 복구, 제한 시간
- [권한과 capability](/ko/docs/services-privileges)
- [서비스 네트워킹](/ko/docs/services-networking)
- [부팅 시 자동 시작](/ko/docs/services-autostart)
- [네트워킹](/ko/docs/networking)과 [CLI와 서버 에이전트](/ko/docs/cli-and-server-agent)
