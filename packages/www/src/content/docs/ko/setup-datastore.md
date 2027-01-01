---
title: "데이터스토어"
description: "암호화된 리포지터리를 담는 스토리지 풀의 크기를 정하고, 늘리고, 백엔드를 고릅니다."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ko
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# 데이터스토어

데이터스토어는 암호화된 리포지터리를 담는, 머신의 스토리지 풀입니다. `rdc machine setup`은 기본적으로 서버 자체 디스크에 로컬 데이터스토어를 만듭니다. 이 백엔드는 단일 머신 배포 거의 전부에 적합하며 서버 외에는 아무것도 필요하지 않습니다.

## 데이터스토어 크기 정하기

`rdc machine setup`의 `--datastore-size`는 사용 가능한 디스크의 비율(`95%`, 기본값) 또는 `50G`, `1T` 같은 절대 크기를 받습니다. 리포지터리의 크기는 `repo create` 때 따로 정하며 실행 중에도 늘릴 수 있으므로 과도하게 할당할 필요가 없습니다.

머신의 여유 공간을 확인합니다.

```bash
rdc machine status server-1 --system
```

## 데이터스토어 늘리기

추가 로컬 데이터스토어, 즉 `rdc datastore list`가 출력하는 데이터스토어는 오프라인으로 크기를 조정합니다. 그 안의 리포지터리를 중지하고, 데이터스토어를 분리한 다음, 크기를 조정하고 다시 연결합니다.

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

크기 조정이 중단되면 같은 명령을 다시 실행합니다. 남은 작업을 마무리합니다.

Ceph의 데이터스토어는 늘리기만 할 수 있으며, 연결된 상태에서 늘립니다. 해당 데이터스토어를 보유한 머신에서 다음을 실행합니다.

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

`rdc machine setup`이 만드는 데이터스토어는 이 목록에 없습니다. 사용 중인 상태로 해당 머신에서 직접 확장합니다.

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

데이터스토어 안의 리포지터리 볼륨은 `rdc repo expand`(실행 중) 또는 `rdc repo resize`(중지됨)로 따로 늘립니다.

## 공유 스토리지에 Ceph 사용

공유 또는 스케일 아웃 스토리지가 필요하면 데이터스토어를 외부 Ceph 클러스터에 만드세요. 데이터스토어는 Ceph 블록 이미지(RBD)에 있고, 머신 간에 옮길 수 있으며, 그 위의 포크도 로컬 데이터스토어에서만큼 빠릅니다.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| 옵션 | 설명 |
|--------|-------------|
| `--backend <type>` | `local`(머신 자체 디스크에 있으며 머신에 머무름) 또는 `rbd`(Ceph, 머신 간 이동 가능) |
| `--pool <name>` | Ceph 풀, 기본값 `rbd` |
| `--image <name>` | RBD 이미지 이름, 기본값은 데이터스토어 이름 |
| `--cluster <name>` | 데이터스토어를 Kubernetes 클러스터에 묶습니다. 이후 Kubernetes 리포지터리만 담습니다 |

구성에는 풀과 이미지 이름만 저장됩니다. Ceph 키링은 머신에 남습니다.

## 이름 있는 데이터스토어에 리포지터리 만들기

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## 데이터스토어 이동 또는 폐기

| 작업 | 명령 |
|------|---------|
| 상태 보기 | `rdc datastore status <datastore>` |
| 다른 머신에 연결 | `rdc datastore attach <datastore> --to <machine>` |
| 사라진 머신에서 넘겨받기 | `rdc datastore attach <datastore> --to <machine> --force` |
| 머신에서 분리 | `rdc datastore detach <datastore>` |
| 데이터스토어 포크 | `rdc datastore fork <datastore> --tag <tag>` |
| 삭제 | `rdc datastore delete <datastore>` |

Ceph의 데이터스토어는 한 번에 한 머신에만 속합니다. `--force`는 이전 머신을 차단하며, 그 머신은 돌아와도 데이터스토어를 건드리지 않습니다. 이를 위해서는 데이터스토어를 쓰는 모든 머신이 최신 버전이어야 합니다. 각 머신을 `rdc machine setup <machine>`으로 업데이트하고 한 번 재시작하세요. 이전 버전은 데이터스토어가 누구의 것인지 알지 못해 두 번째로 마운트할 수 있으며, 그러면 데이터가 파괴됩니다. 또한 모든 데이터스토어에 Ceph 연결 하나를 쓰므로, 하나에서 차단되면 나머지도 멈춥니다.

소유자로 기록된 머신이 없으면 이전 버전이 마지막으로 그 데이터스토어를 사용했을 수 있으며, `--force`만으로는 거부됩니다. `--old-machine-is-gone`은 그 머신이 계속 꺼져 있거나 이전 버전을 다시는 시작하지 않는 경우에만 추가하세요. 사라진 머신에서는 포크를 넘겨받을 수 없습니다. 부모에서 새 포크를 만드세요.

각 머신의 Ceph 키에는 `mon 'profile rbd'` 및 `osd 'profile rbd pool=<pool>'` 권한이 필요합니다. 권한이 더 좁은 키로는 재시작 후 데이터스토어가 분리된 상태로 남고 `--force`가 거부됩니다.

## 관련 문서

- 세 명령으로 시작하려면 [머신 설정](/ko/docs/setup)
- 두 백엔드의 비교는 [아키텍처](/ko/docs/architecture)
- 클러스터와 영구 볼륨은 [Kubernetes](/ko/docs/kubernetes)
- 리포지터리 생성과 크기 조정은 [리포지터리](/ko/docs/repositories)
