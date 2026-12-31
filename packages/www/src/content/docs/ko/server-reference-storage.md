---
title: "서버 레퍼런스: 스토리지"
description: "서버의 데이터스토어 백엔드인 로컬 디스크와 Ceph, 각각에서 포크에 드는 비용, 클러스터 노드용 배포 명령."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ko
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 서버 레퍼런스: 스토리지

데이터스토어는 머신의 리포지터리를 담습니다. 기본값인 로컬(머신 자체 디스크)이거나, 외부 Ceph 클러스터가 뒷받침합니다. 백엔드는 데이터스토어를 만들 때 선택합니다. 리포지터리 명령은 두 백엔드에서 똑같이 동작합니다. 명령 개요는 [서버 레퍼런스: 명령](/ko/docs/server-reference-commands)을 참고하세요.

## 데이터스토어 초기화

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

옵션과 이동 및 폐기 명령은 [머신 설정: 데이터스토어](/ko/docs/setup-datastore)에 있습니다.

## 포크 방식의 차이

- **로컬:** 각 리포지터리를 `rdc repo fork`로 개별적으로 포크합니다.
- **Ceph:** 리포지터리는 같은 방식으로 포크하며, `rdc datastore fork {datastore} --tag {tag}`로 데이터스토어 전체를 한 번에 포크할 수도 있습니다.

두 백엔드 모두에서 포크는 바뀌지 않은 데이터를 원본과 공유하므로, 크기와 관계없이 몇 초 만에 준비되고 변경이 생길 때만 추가 디스크를 사용합니다. 모델은 [아키텍처](/ko/docs/architecture)를 참고하세요.

두 백엔드 모두에서 모든 리포지터리는 자체 키로 암호화됩니다. 그 아래의 Ceph 볼륨은 한 번 더 암호화되지 않습니다. Ceph 백엔드에서 노드 메모리는 Ceph 클러스터 자체의 튜닝을 따릅니다. 두 번째 머신이 같은 데이터스토어를 읽기 전용으로 연결할 수 있어서, 읽기 위주의 스케일 아웃에 알맞습니다.

## openSUSE Leap의 Ceph 패키지

openSUSE Leap 16.0에서 Rediacc는 업스트림 OBS 리포지터리에서 고정된 버전의 `ceph-common`과 `cephadm` 빌드를 설치합니다. OBS는 최신 빌드만 유지하므로 OBS가 다시 빌드하면 고정된 빌드는 사라집니다. 사본에서 설치하려면 `/etc/rediacc/ceph-zypper-mirror`의 첫 줄에 URL 하나를 넣으세요.

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

서명 검사가 계속 켜져 있으므로 미러는 OBS 리포지터리를 수정 없이 제공해야 합니다. 다시 서명한 리포지터리는 거부됩니다. 환경 변수 `REDIACC_CEPH_ZYPPER_MIRROR`가 파일보다 우선하며, 유효하지 않은 값은 로그 한 줄과 함께 무시됩니다.

## 클러스터 노드

클러스터 노드에서는 아무것도 입력할 필요가 없습니다. `rdc repo up`이 리포지터리의 `manifests/` 폴더에 있는 파일을 그 리포지터리의 네임스페이스에 적용합니다. `kubectl`을 사용하려면 워크스테이션에서 클러스터의 kubeconfig로 실행하세요.

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

사용자 워크플로는 `rdc cluster`와 리포지터리 명령으로 진행하며 [Kubernetes](/ko/docs/kubernetes)에 있습니다.

## 관련 문서

- [서버 레퍼런스](/ko/docs/server-reference)
- [Kubernetes 플랫폼](/ko/docs/kubernetes-platform)
- [머신 설정](/ko/docs/setup)
