---
title: "Kubernetes 클러스터"
description: "rdc cluster로 클러스터를 선언, 프로비저닝, 확장, 스냅샷, 제거합니다."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: ko
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Kubernetes 클러스터

클러스터는 프라이빗 네트워크 위에 있는, 이름이 붙은 노드 풀의 집합입니다. 먼저 구성에 선언하고 나중에 프로비저닝합니다. 이 페이지는 수명 주기 명령을 다룹니다. 모델과 포크는 [Kubernetes](/en/docs/kubernetes)를 참고하세요.

## 클러스터 만들기

1. 클러스터와 풀을 선언합니다. 아직 프로비저닝되는 것은 없습니다.

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   풀 사양은 `name:role:count[:size]`입니다. 역할은 `ceph`, `k8s-server`, `k8s-agent`, `hyperconverged`입니다. 클러스터의 컨트롤 서버는 한 대입니다. 여러 대를 선언해도 첫 번째만 설치됩니다. 하이퍼컨버지드 노드는 스토리지와 Kubernetes를 함께 실행하며 둘이 메모리를 두고 경쟁하므로 명시적으로 선택해야 합니다.

2. 머신을 프로비저닝하고, 각 머신에 Rediacc 에이전트를 설정하고, 구성 요소를 설치합니다. Ceph가 먼저입니다.

   ```bash
   rdc cluster create prod
   ```

클라우드 공급자는 `rdc machine provision`과 마찬가지로 OpenTofu로 프로비저닝합니다. `--provider kvm`은 로컬 테스트 클러스터를 만듭니다([실험적 VM](/en/docs/experimental-vms) 참고).

## 클러스터 확인과 변경

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` 풀은 그 자리에서 확장됩니다. 이 방식으로 풀을 키우는 것은 아직 `--provider kvm`에서만 됩니다. 클라우드 공급자에서는 먼저 머신을 만든 다음 `rdc cluster join`으로 추가하세요. `ceph` 풀을 키우는 일은 cephadm으로 직접 합니다.

## kubeconfig 가져오기

```bash
rdc cluster kubeconfig prod
```

kubeconfig는 필요할 때 SSH로 가져와 소유자만 접근할 수 있는 권한으로 로컬에 캐시됩니다. 구성 파일에는 저장되지 않습니다.

## 클러스터 스냅샷

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

스냅샷은 Ceph 기반 데이터스토어 전체를 한 시점에 담으며 아무것도 멈추지 않습니다. 크래시 일관성 스냅샷이므로, 특정 쓰기를 포함해야 한다면 먼저 그것을 동기화하세요. 로컬 백엔드의 데이터스토어는 스냅샷 대상 밖으로 표시됩니다.

## 관련 문서

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes 플랫폼](/en/docs/kubernetes-platform)
- [머신 설정](/en/docs/setup)
