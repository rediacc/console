---
title: "서버 레퍼런스: 명령"
description: "서버의 리포지터리, compose, 데몬, 프록시, 상태, 체크포인트, 유지 관리를 위한 rdc 명령과, 서버 자체에서 실행하는 몇 가지 명령."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ko
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# 서버 레퍼런스: 명령

모든 서버 작업에는 워크스테이션에서 실행되고, 자격 증명을 처리하고, 머신을 해석하는 `rdc` 명령이 있습니다. 몇 가지 명령은 Rediaccfile 안이나 `rdc term connect`로 연 root 셸에서, 서버 자체에서 실행됩니다. 모든 플래그는 각 명령에 `--help`를 붙여 확인하세요. 워크플로는 [서버 레퍼런스](/en/docs/server-reference)를 참고하세요.

## 리포지터리

| 작업 | 명령 |
|---|---|
| 목록 | `rdc repo list -m server-1` |
| 세부 정보 | `rdc repo status my-app` |
| 생성 | `rdc repo create my-app -m server-1 --size 2G` |
| 시작(마운트 후 `up()`) | `rdc repo up my-app` |
| 중지(`down()`) | `rdc repo down my-app` |
| 포크(크기와 관계없이 몇 초 만에 준비) | `rdc repo fork my-app --tag {tag}` |
| 실행 중 확장 | `rdc repo expand my-app --size 4G` |
| 모든 데이터와 함께 삭제 | `rdc repo delete my-app` |

## Compose와 Docker

Rediaccfile 안에서 `up()`과 `down()`은 서버의 Rediacc 에이전트 명령인 `renet compose`로 서비스를 시작하고 중지합니다.

```bash
renet compose -- up -d
renet compose -- down
```

워크스테이션에서는 `rdc`로 로그를 읽고 컨테이너에서 명령을 실행합니다.

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

compose는 `docker-compose.yml`이 있는 디렉터리에서 실행하세요.

## 상태

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## 데몬

각 리포지터리에는 리포지터리와 함께 시작되고 중지되는 자체 Docker 데몬이 있습니다.

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## 프록시

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

서버에서는 `sudo renet proxy status`, `sudo renet proxy routes`, `sudo renet proxy health`가 프록시, 라우트, 라우트 상태를 보고합니다. 라우트는 컨테이너 레이블에서 옵니다. [네트워킹](/en/docs/networking)을 참고하세요.

## 체크포인트

체크포인트는 실행 중인 컨테이너의 상태를 저장하므로, 포크나 복원이 컨테이너를 멈춘 지점부터 다시 이어 갈 수 있습니다. 포크하면서 체크포인트를 함께 저장하세요.

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

포크는 첫 `rdc repo up`에서 저장된 프로세스를 다시 이어 갑니다. 메모리 이미지는 생성한 이후 디스크에서 아무것도 실행되지 않은 경우에만 복원됩니다. 그렇지 않으면 앱은 디스크에서 시작되며, rdc가 이를 알려 줍니다. [라이브 마이그레이션 규칙](/en/docs/rules-of-rediacc-criu)을 참고하세요.

## 백업

`rdc backup snapshot`과 `rdc repo push` 또는 `rdc repo pull`을 사용하세요. 이 명령들이 자격 증명과 머신 해석을 관리합니다. [백업 및 복원](/en/docs/backup-restore)을 참고하세요.

## 유지 관리

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## 파일 시스템 샌드박스

`rdc term connect my-app`이나 `rdc vscode connect my-app`으로 리포지터리에 연 셸 세션은 해당 리포지터리의 파일로만 제한됩니다. 이 제한은 서버가 적용하며, 따로 설정할 것은 없습니다.

## Hub

`renet hub`는 서버에서 사용자별 환경을 설치하고 관리합니다. [Hub](/en/docs/hub)를 참고하세요.

## 관련 문서

- [서버 레퍼런스](/en/docs/server-reference)
- [서버 레퍼런스: 스토리지](/en/docs/server-reference-storage)
- [CLI와 서버 에이전트](/en/docs/cli-and-server-agent)
