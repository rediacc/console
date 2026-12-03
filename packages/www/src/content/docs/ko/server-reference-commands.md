---
title: "서버 레퍼런스: 명령"
description: "서버의 리포지토리, compose, 데몬, 프록시, 상태, 체크포인트, 유지 관리를 위한 renet 명령."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ko
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 서버 레퍼런스: 명령

`renet`은 서버 측 바이너리이며 root(`sudo`)가 필요합니다. 대부분의 작업에는 자격 증명과 머신 해석을 처리하는 `rdc` 대응 명령이 있으며, 워크스테이션에서는 그쪽을 쓰는 것이 좋습니다. 모든 플래그는 `renet <command> --help`로 확인하세요. 구성과 워크플로는 [서버 레퍼런스](/en/docs/server-reference)를 참고하세요.

## 리포지토리

| 작업 | 명령 |
|---|---|
| 목록 | `renet repository list` |
| 세부 정보 | `renet repository status --name {uuid}` |
| 생성 | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| 시작(마운트 후 `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| 중지(`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| 포크(즉시, 쓰기 시 복사) | `renet repository fork --name {uuid} --tag {tag}` |
| 실행 중 확장 | `renet repository expand --name {uuid} --size 4G` |
| 모든 데이터와 함께 삭제 | `renet repository delete --name {uuid} --network-id {id}` |

## Compose와 Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

compose는 `docker-compose.yml`이 있는 디렉터리에서 실행하세요.

## 상태

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## 데몬

각 리포지토리에는 자체 Docker 데몬이 있습니다.

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## 프록시

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

라우트는 컨테이너 레이블에서 옵니다. [네트워킹](/en/docs/networking)을 참고하세요.

## 체크포인트

체크포인트는 실행 중인 컨테이너의 상태를 저장합니다(CRIU).

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## 백업

자격 증명과 머신 해석을 관리하므로 `renet backup` 명령 대신 `rdc backup snapshot`과 `rdc repo push` 또는 `rdc repo pull`을 사용하세요. [백업 및 복원](/en/docs/backup-restore)을 참고하세요.

## 유지 관리

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## 파일 시스템 샌드박스

리포지토리로의 SSH 세션은 Landlock 파일 시스템 샌드박스 안에서 실행됩니다. `renet sandbox-exec --detect`는 커널이 이를 지원하는지 알려 줍니다.

## Hub

`renet hub`는 사용자별 환경을 설치하고 관리합니다. [Hub](/en/docs/hub)를 참고하세요.

## 관련 문서

- [서버 레퍼런스](/en/docs/server-reference)
- [서버 레퍼런스: 스토리지](/en/docs/server-reference-storage)
- [rdc와 renet 비교](/en/docs/rdc-vs-renet)
