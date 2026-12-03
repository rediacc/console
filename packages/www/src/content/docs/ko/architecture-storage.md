---
title: 스토리지와 암호화
description: LUKS로 리포지토리를 암호화하는 방식, 두 가지 데이터스토어 백엔드, Kubernetes 리포지토리
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: ko
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 스토리지와 암호화

리포지토리는 머신별 데이터스토어에 보관되는 LUKS 암호화 디스크 이미지입니다. 이 페이지는 암호화 모델, 두 가지 데이터스토어 백엔드, Kubernetes 리포지토리를 다룹니다. 전체 설계는 [아키텍처](/en/docs/architecture)를 참고하세요.

## LUKS 암호화

리포지토리는 서버의 데이터스토어(기본값 `/mnt/rediacc`)에 저장됩니다. 각 리포지토리는 다음과 같습니다.

1. 무작위로 생성된 암호화 암호를 갖습니다. 이를 자격 증명이라고 부릅니다.
2. 이미지 파일 하나, `{datastore}/repos/{guid}.img`입니다.
3. 접근할 때 `cryptsetup`으로 열립니다.

자격 증명은 CLI 구성에 저장되며 서버에는 **절대** 저장되지 않으므로, 이것 없이는 데이터를 읽을 수 없습니다. 자동 시작을 켜면 보조 키 파일이 서버에 남아 부팅 시 리포지토리가 마운트됩니다.

## 스토리지 백엔드

백엔드는 `datastore init` 때 한 번 선택합니다.

| 백엔드 | 바이트가 있는 곳 | 포크 방식 |
|---|---|---|
| **로컬**(기본) | 머신 디스크 위의 루프 기반 BTRFS 파일 시스템, 그 안에 LUKS 이미지 | `cp --reflink=always` 한 번 |
| **Ceph RBD** | 외부 Ceph 클러스터의 RBD 이미지, 그 위에 일반 BTRFS | RBD 스냅샷, 보호, 복제 |

두 백엔드는 같은 리포지토리 모델을 제공하므로 `repo` 명령, 백업, 포크가 똑같이 동작합니다. Ceph에서는 데이터스토어 계층에서 LUKS를 쓰지 않고, 테넌트별 격리는 RADOS 네임스페이스가 맡습니다. 각 백엔드의 초기화는 [머신 설정](/en/docs/setup)을, 데이터스토어 명령은 [서버 레퍼런스](/en/docs/server-reference)를 참고하세요.

## Kubernetes 리포지토리

머신은 **클러스터**도 호스팅할 수 있습니다. 클러스터가 컨테이너이고, Kubernetes 리포는 그 안의 네임스페이스입니다.

- 각 노드의 클러스터 상태는 쓰기 시 복사(copy-on-write) 이미지 파일에 있으므로, 클러스터는 이미지 집합으로서 포크되고 마이그레이션됩니다.
- Kubernetes 리포는 네임스페이스 `<repo>`와 그 볼륨입니다. 영구 볼륨은 별도의 쓰기 시 복사 단위여서 리포별 포크가 서로 독립적입니다.
- `KUBECONFIG`는 Docker 리포지토리에 `DOCKER_HOST`가 주입되는 방식으로 주입됩니다.

`rdc cluster fork`는 데이터를 포함해 클러스터 전체를 복제하고, `rdc cluster migrate`는 짧은 전환으로 다른 머신이나 데이터센터로 옮깁니다. 모델, 명령, 측정된 전환 시간은 [Kubernetes](/en/docs/kubernetes)를 참고하세요.

## 관련 문서

- [아키텍처](/en/docs/architecture)
- [머신 설정](/en/docs/setup)
- [Kubernetes](/en/docs/kubernetes)
