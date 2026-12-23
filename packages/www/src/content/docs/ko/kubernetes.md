---
title: "Kubernetes"
description: "Docker와 같은 리포지토리 모델로 Kubernetes를 실행합니다: 리포지토리는 네임스페이스이며, 실행 중인 클러스터는 데이터와 함께 포크하거나 옮길 수 있습니다."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: ko
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

Kubernetes 클러스터는 Docker 리포지토리와 같은 모델을 따릅니다. 클러스터는 이름 있는 머신 집합이고, 리포지토리는 그 안의 네임스페이스이며, 포크는 데이터를 즉시 복사합니다. 실행 중인 클러스터는 데이터와 함께 포크하거나, 짧은 전환으로 같은 Ceph 스토리지의 다른 머신으로 옮길 수 있습니다. 워크로드는 대상에서 다시 시작되므로, 이는 무중단이 아니라 측정된 전환입니다. 다른 Ceph 스토리지의 클러스터로 이동하는 것은 실험적 기능입니다. 명령은 이를 지원하지만, 처음부터 끝까지 검증되지는 않았습니다.

클러스터는 Rediacc가 설치하고 관리하는 [k3s](https://k3s.io/)를 실행합니다.

## 개념

| 개념 | Docker 리포지토리 | Kubernetes 리포지토리 |
|---|---|---|
| 런타임 거처 | 격리된 Docker 데몬 | 클러스터의 네임스페이스 |
| 환경 변수 | `DOCKER_HOST` | `KUBECONFIG` |
| 배포 래퍼 | `renet compose` | `renet kube` |
| 포크 | 리포지토리의 복사본 | 네임스페이스와 그 볼륨의 복사본 |
| 위치 전체 복사 | 해당 없음 | `rdc cluster fork`, `rdc cluster migrate` |

클러스터 노드는 `<cluster>-<pool>-<n>`이라는 이름의 일반 머신으로 등록됩니다. 상태, 터미널, 백업 명령은 그대로 동작합니다.

## 클러스터에 리포지토리 만들기

리포지토리의 거처가 런타임을 결정합니다. 유형 플래그는 없습니다.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

대부분의 리포지토리 명령은 Kubernetes 리포지토리를 받아들이고 배치를 스스로 해석합니다. `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` 등이 그렇습니다. `kubectl`을 직접 쓰려면 다음과 같이 합니다.

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Rediaccfile에서 두 런타임 모두 지원

리포지토리를 Docker와 Kubernetes 사이에서 옮기는 것은 매니페스트 변환이 아니라 관례에 의존합니다. `up()`과 `down()` 아래에 두 경로를 모두 제공하는 리포지토리는 양방향으로 자유롭게 옮겨 다닙니다. 클러스터 대상에서는 `KUBECONFIG`가, 머신 대상에서는 `DOCKER_HOST`가 설정됩니다.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

대상의 런타임이 없는 리포지토리는 데이터 전송 뒤에 없는 경로를 알리는 메시지와 함께 거부됩니다. 아무것도 손상되지 않습니다.

## 리포지토리 포크

```bash
rdc repo fork shop --tag joseph
```

같은 클러스터에 네임스페이스 `shop-joseph`를 만들고, 모든 볼륨을 복사하고, 워크로드를 배포합니다. 포크 URL은 부모의 와일드카드 인증서 아래에서 즉시 동작합니다. 포크는 데이터 크기와 관계없이 항상 데이터를 복사하며 몇 초가 걸립니다. URL은 [네트워킹](/en/docs/networking)을 참고하세요.

## 클러스터 전체 포크 또는 이동

클러스터 전체 작업은 모든 리포지토리가 있는 위치 전체에 작용합니다.

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

복사는 전원이 껐다 켜진 것과 같은 크래시 일관성입니다. 기본적으로 클러스터 포크는 쓰기를 임시 오버레이에 둡니다(`--writes local`). 내구성 있는 복제본을 원하면 `--writes ceph`를 주세요. 두 클러스터가 호스트 하나를 공유할 수 없으므로 포크의 대상은 다른 클러스터여야 합니다.

## 관련 문서

- [Kubernetes 클러스터](/en/docs/kubernetes-clusters): 선언, 프로비저닝, 확장, 스냅샷
- [Kubernetes 플랫폼](/en/docs/kubernetes-platform): 스토리지, 배포판, 레지스트리, URL
- [네트워킹](/en/docs/networking)
- [아키텍처](/en/docs/architecture)
