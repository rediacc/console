---
title: "서버 레퍼런스: 스토리지"
description: "서버의 데이터스토어 백엔드인 로컬 BTRFS와 Ceph RBD, 각각에서 포크가 동작하는 방식, 클러스터 노드용 renet kube."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ko
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 서버 레퍼런스: 스토리지

데이터스토어는 머신의 리포지토리를 담습니다. 기본값인 로컬(머신 디스크의 BTRFS 파일 시스템)이거나, RBD 이미지를 통해 외부 Ceph 클러스터가 뒷받침합니다. 백엔드는 데이터스토어를 초기화할 때 선택합니다. 리포지토리 명령은 두 백엔드에서 똑같이 동작합니다. 명령 개요는 [서버 레퍼런스: 명령](/en/docs/server-reference-commands)을 참고하세요.

## 데이터스토어 초기화

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## 포크 방식의 차이

- **로컬:** 포크는 리포지토리 이미지의 BTRFS reflink입니다.
- **Ceph:** 포크는 보호 후 복제된 RBD 스냅샷입니다. 데이터스토어 수준에서는 `renet datastore fork --parent {image} --tag {tag}`로 만듭니다.

둘 다 쓰기 시 복사(copy-on-write)이며 데이터 크기와 관계없이 일정한 시간이 걸립니다. 모델은 [아키텍처](/en/docs/architecture)를 참고하세요.

Ceph 백엔드에는 이미지별 암호화 계층이 없으므로 노드 메모리는 Ceph 데몬 튜닝을 따릅니다. 두 번째 클라이언트가 같은 이미지를 로컬 쓰기 시 복사 오버레이와 함께 읽기 전용으로 매핑할 수 있어서, 읽기 위주의 스케일 아웃에 알맞습니다.

## openSUSE Leap의 Ceph 패키지

openSUSE Leap 16.0에서 `renet ceph install`은 업스트림 OBS 리포지토리에서 고정된 버전의 `ceph-common`과 `cephadm` 빌드를 설치합니다. OBS는 최신 빌드만 유지하므로 OBS가 다시 빌드하면 고정된 빌드는 사라집니다. 사본에서 설치하려면 `/etc/rediacc/ceph-zypper-mirror`의 첫 줄에 URL 하나를 넣으세요.

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

서명 검사가 계속 켜져 있으므로 미러는 OBS 리포지토리를 수정 없이 제공해야 합니다. 다시 서명한 리포지토리는 거부됩니다. 환경 변수 `REDIACC_CEPH_ZYPPER_MIRROR`가 파일보다 우선하며, 유효하지 않은 값은 로그 한 줄과 함께 무시됩니다.

## 클러스터 노드

클러스터 노드에서 `renet kube`는 `renet compose`에 대응합니다. `KUBECONFIG`를 설정하고 Rediaccfile의 `up()`에서 매니페스트나 Helm 차트를 적용합니다.

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

사용자 워크플로는 `rdc cluster`와 리포지토리 명령으로 진행하며 [Kubernetes](/en/docs/kubernetes)에 있습니다.

## 관련 문서

- [서버 레퍼런스](/en/docs/server-reference)
- [Kubernetes 플랫폼](/en/docs/kubernetes-platform)
- [머신 설정](/en/docs/setup)
