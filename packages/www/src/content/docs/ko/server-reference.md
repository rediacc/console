---
title: "서버 레퍼런스"
description: "리포지터리 파일이 있는 위치, 리포지터리를 계속 실행하는 백그라운드 서비스, Rediacc 서버의 일상 작업."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ko
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 서버 레퍼런스

이 페이지는 일상적인 `rdc` 명령 이상이 필요한 작업에서 Rediacc 서버가 제공하는 것을 다룹니다. 리포지터리 파일이 있는 위치, 리포지터리를 계속 실행하는 요소, 일반적인 작업 방법입니다. 대부분의 작업은 워크스테이션에서 `rdc`로 합니다. 전체 설계는 [아키텍처](/ko/docs/architecture)를, Rediacc의 두 부분은 [CLI와 서버 에이전트](/ko/docs/cli-and-server-agent)를 참고하세요.

## 디렉터리 구조

데이터스토어는 머신의 모든 리포지터리를 담으며, 기본 위치는 `/mnt/rediacc`입니다. 리포지터리의 파일은 마운트되어 있는 동안에만 읽을 수 있고, `rdc term connect my-app`으로 연 셸은 리포지터리 안에서 시작합니다. 각 서비스에는 자체 디렉터리가 있습니다.

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker 이미지, 볼륨, 컨테이너 데이터도 리포지터리 안에 저장되므로, 리포지터리와 함께 암호화되고 백업과 포크에도 함께 따라갑니다.

## Systemd 서비스

Rediacc 에이전트는 머신에서 백그라운드 서비스로 실행되며, 정상 운영 중에는 신경 쓸 필요가 없습니다. 이 서비스들은 다음을 수행합니다.

- 마운트된 리포지터리마다 격리된 Docker 데몬을 하나씩 실행합니다.
- 리버스 프록시의 라우트를 실행 중인 컨테이너와 동기화합니다.
- 부팅할 때 자동 시작 리포지터리를 마운트하고, 몇 분마다 내려간 자동 시작 리포지터리를 재시작합니다.

`rdc machine status server-1`이 이 서비스들을 보여 주고, `rdc machine health server-1`은 실행되지 않는 서비스를 알려 줍니다. 업그레이드 후에는 `rdc machine restart-services server-1`이 서비스를 새 버전으로 옮깁니다. [자동 시작](/ko/docs/services-autostart)을 참고하세요.

## 일반 작업

### 컨테이너에서 명령 실행

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### 구성 변경 후 서비스 다시 만들기

워크스테이션에서 `rdc repo up`을 다시 실행합니다.

```bash
rdc repo up my-app
```

바뀐 컨테이너가 다시 만들어집니다. 리포지터리 셸 안에서는 `docker-compose.yml`이 있는 디렉터리에서 `renet compose -- up -d`를 실행하면 서비스 하나에 대해 같은 작업을 합니다.

### 컨테이너를 실행하는 데몬 찾기

```bash
rdc machine status server-1
```

보고서는 각 리포지터리와 그 컨테이너를 나열합니다. `rdc repo status my-app`은 리포지터리 하나로 범위를 좁힙니다.

### 리포지터리 만들기와 시작

1. 만듭니다. 리포지터리는 기본적으로 암호화됩니다.

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. 리포지터리에 `docker-compose.yml`과 `Rediaccfile`을 추가합니다.
3. 시작합니다.

   ```bash
   rdc repo up my-app
   ```

## 팁

- compose는 `docker-compose.yml`이 있는 디렉터리에서 실행하세요.
- 배포 후에는 `.rediacc.json`에 있는 서비스의 주소 슬롯을 절대 바꾸지 마세요.
- 남은 리소스를 찾으려면 가끔 `rdc machine prune server-1 --dry-run`을 실행하세요.
- 위험한 변경 전에는 백업 스냅샷을 만드세요(`rdc backup snapshot`).
- 리포지터리의 암호를 잃으면 데이터를 잃습니다.

## 관련 문서

- [서버 레퍼런스: 명령](/ko/docs/server-reference-commands)
- [서버 레퍼런스: 스토리지](/ko/docs/server-reference-storage)
- [네트워킹](/ko/docs/networking)
- [Hub](/ko/docs/hub)
