---
title: "서버 레퍼런스"
description: "Rediacc 서버에서 직접 작업하기 위한 디렉터리 구조, systemd 서비스, 일상적인 워크플로."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ko
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 서버 레퍼런스

이 페이지는 SSH로 본 Rediacc 서버의 모습을 설명합니다. 파일이 있는 위치, 실행 중인 서비스, 일반적인 작업 방법입니다. 대부분의 작업은 워크스테이션에서 `rdc`로 합니다. 서버에 직접 접근하는 것은 디버깅용입니다. 아키텍처는 [아키텍처](/en/docs/architecture)를, 두 도구의 차이는 [rdc와 renet 비교](/en/docs/rdc-vs-renet)를 참고하세요.

## 디렉터리 구조

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}`는 리포지토리의 네트워크 ID이며 `renet list repositories`로 표시됩니다.

## Systemd 서비스

각 리포지토리에는 다음 유닛이 있습니다.

| 유닛 | 용도 |
|---|---|
| `rediacc-docker-{id}.service`와 `.socket` | 격리된 Docker 데몬과 그 소켓 |
| `rediacc-loopback-{id}.service` | 루프백 IP 별칭 |
| `rediacc-k3s-{id}.service` | 클러스터 노드(클러스터 호스트만) |

모든 리포지토리가 공유하는 것:

| 유닛 | 용도 |
|---|---|
| `rediacc-router.service` | 라우트 검색 |
| `rediacc-autostart.service` | 부팅할 때 리포지토리 마운트 |
| `rediacc-autostart-reconcile.timer` | 몇 분마다 내려간 자동 시작 리포지토리를 재시작 |

## 일반 작업

모든 `renet` 명령에는 root가 필요합니다. `renet compose`와 `renet docker`는 전달할 인수 앞에 `--`가 필요합니다.

### 컨테이너에서 명령 실행

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### 구성 변경 후 서비스 다시 만들기

`docker-compose.yml`이 있는 디렉터리에서 실행합니다.

```bash
sudo renet compose -- up -d
```

바뀐 컨테이너가 다시 만들어집니다.

### 컨테이너를 실행하는 데몬 찾기

```bash
renet list containers
```

같은 Docker 소켓에는 `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`로 직접 접근할 수도 있습니다.

### 리포지토리 만들기와 시작

1. 만듭니다. 리포지토리는 기본적으로 암호화됩니다.

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. 마운트에 `docker-compose.yml`, `Rediaccfile`, `.rediacc.json`을 추가합니다.
3. 시작합니다.

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## 팁

- compose는 `docker-compose.yml`이 있는 디렉터리에서 실행하세요.
- 배포 후에는 `.rediacc.json`의 슬롯 할당을 절대 바꾸지 마세요.
- 레거시 `/var/run/` 경로가 아니라 `/run/rediacc/...` 소켓 경로를 사용하세요.
- 고아가 된 네트워크와 IP를 찾으려면 가끔 `renet prune --dry-run`을 실행하세요.
- 위험한 변경 전에는 백업 스냅샷을 만드세요(`rdc backup snapshot`).
- 리포지토리의 암호를 잃으면 데이터를 잃습니다.

## 관련 문서

- [서버 레퍼런스: 명령](/en/docs/server-reference-commands)
- [서버 레퍼런스: 스토리지](/en/docs/server-reference-storage)
- [네트워킹](/en/docs/networking)
- [Hub](/en/docs/hub)
