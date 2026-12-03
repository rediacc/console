---
title: "데이터스토어"
description: "암호화된 리포지토리를 담는 스토리지 풀의 크기를 정하고, 늘리고, 백엔드를 고릅니다."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ko
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 데이터스토어

데이터스토어는 리포지토리 이미지를 담는, 머신의 스토리지 풀입니다. `rdc machine setup`은 기본적으로 로컬 데이터스토어를 만듭니다. 서버 자체 디스크 위의 파일 기반 BTRFS 파일 시스템입니다. 이 백엔드는 단일 머신 배포 거의 전부에 적합하며 서버 외에는 아무것도 필요하지 않습니다.

## 데이터스토어 크기 정하기

`rdc machine setup`의 `--datastore-size`는 사용 가능한 디스크의 비율(`95%`, 기본값) 또는 `50G`, `1T` 같은 절대 크기를 받습니다. 리포지토리의 크기는 `repo create` 때 따로 정하며 실행 중에도 늘릴 수 있으므로 과도하게 할당할 필요가 없습니다.

머신의 여유 공간을 확인합니다.

```bash
rdc machine status server-1 --system
```

## 데이터스토어 늘리기

`rdc datastore list`가 출력하는 데이터스토어 이름을 지정해 온라인으로 크기를 조정합니다.

```bash
rdc datastore resize ds-server-1 --size 200G
```

데이터스토어 안의 리포지토리 볼륨은 `rdc repo expand`(실행 중) 또는 `rdc repo resize`(중지됨)로 따로 늘립니다.

## 공유 스토리지에 Ceph 사용

공유 또는 스케일 아웃 스토리지가 필요하면 데이터스토어를 외부 Ceph 클러스터에 만드세요. 데이터스토어는 BTRFS가 위에 올라간 RBD 이미지에 있으며, 포크는 BTRFS reflink 대신 RBD 쓰기 시 복사 복제를 사용합니다.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| 옵션 | 설명 |
|--------|-------------|
| `--backend <type>` | `local`(파일 기반, 머신에 머무름) 또는 `rbd`(Ceph, 머신 간 이동 가능) |
| `--pool <name>` | Ceph 풀, 기본값 `rbd` |
| `--image <name>` | RBD 이미지 이름, 기본값은 데이터스토어 이름 |
| `--cluster <name>` | 데이터스토어를 Kubernetes 클러스터에 묶습니다. 이후 Kubernetes 리포지토리만 담습니다 |

구성에는 풀과 이미지 이름만 저장됩니다. Ceph 키링은 머신에 남습니다.

## 이름 있는 데이터스토어에 리포지토리 만들기

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## 데이터스토어 이동 또는 폐기

| 작업 | 명령 |
|------|---------|
| 상태 보기 | `rdc datastore status <datastore>` |
| 다른 머신에 연결 | `rdc datastore attach <datastore> --to <machine>` |
| 머신에서 분리 | `rdc datastore detach <datastore>` |
| 데이터스토어 포크 | `rdc datastore fork <datastore> --tag <tag>` |
| 삭제 | `rdc datastore delete <datastore>` |

## 관련 문서

- 세 명령으로 시작하려면 [머신 설정](/en/docs/setup)
- 두 백엔드의 비교는 [아키텍처](/en/docs/architecture)
- 클러스터와 영구 볼륨은 [Kubernetes](/en/docs/kubernetes)
- 리포지토리 생성과 크기 조정은 [리포지토리](/en/docs/repositories)
