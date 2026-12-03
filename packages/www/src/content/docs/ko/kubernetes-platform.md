---
title: "Kubernetes 플랫폼"
description: "Rediacc 클러스터의 스토리지, 지원 배포판, 이미지 레지스트리, 서비스 URL, 번들된 서드파티 소프트웨어."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: ko
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes 플랫폼

이 페이지는 Rediacc 클러스터가 워크로드 아래에서 제공하는 것을 설명합니다. 스토리지, Kubernetes 배포판, 이미지 풀, 서비스 URL입니다. 명령은 [Kubernetes](/en/docs/kubernetes)와 [Kubernetes 클러스터](/en/docs/kubernetes-clusters)를 참고하세요.

## 스토리지

영구 볼륨은 별도의 쓰기 시 복사(copy-on-write) 단위이므로 리포지토리마다 서로 독립적으로 포크됩니다. 백엔드는 두 가지입니다.

- **Ceph.** 볼륨은 Ceph 블록 이미지입니다. Ceph 풀은 Kubernetes 밖에서 renet이 프로비저닝하며, 격리를 위해 클러스터와 포크마다 자체 네임스페이스를 갖습니다. Ceph는 일반 Docker 리포지토리도 뒷받침하며, 클러스터 포크는 Kubernetes 아래의 이미지를 복제합니다.
- **로컬.** Ceph가 없으면 각 볼륨은 머신 데이터스토어에 있는 작은 쓰기 시 복사 이미지 파일이며, 포크할 때 복제됩니다.

데이터스토어 명령은 [서버 레퍼런스](/en/docs/server-reference-storage)를 참고하세요.

## 배포판

| 배포판 | 상태 |
|---|---|
| k3s | 기본값이며 내장되어 renet이 설치합니다. 번들된 Traefik과 로드 밸런서는 Rediacc 프록시를 쓰도록 비활성화됩니다. |
| 외부 | kubeconfig를 가져와 사용합니다. 상태 점검과 kubeconfig 접근은 동작하고, 수명 주기 명령은 해당되지 않는다고 알려 줍니다. |

클러스터 포크와 마이그레이션은 상태를 내장할 수 없는 배포판에서는 분명한 오류와 함께 실행을 거부합니다.

## 이미지 레지스트리

컨트롤 노드의 선택적 풀 스루 캐시는 업스트림 요청 제한과 풀 거부를 피하게 해 줍니다. docker.io, ghcr.io, quay.io를 캐시합니다. 피어 투 피어 미러를 쓰면 노드끼리 이미 받은 이미지를 공유할 수 있으며, `rdc cluster create --embedded-registry`로 켭니다. 레지스트리는 캐시일 뿐이며, 포크와 이동은 클러스터가 이미 가진 이미지를 함께 옮깁니다.

## 서비스 URL

Kubernetes 리포지토리 URL은 가장 왼쪽 레이블에 네임스페이스를, 두 번째에 클러스터를 둡니다.

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

네임스페이스와 포크는 부모의 와일드카드 인증서와 DNS 레코드를 물려받으므로 포크 URL은 즉시 동작합니다. 라우터는 `rediacc.*` 값이 주석으로 달린 서비스를 찾아내며, 이는 Docker 레이블에 대응하는 Kubernetes 방식입니다. [네트워킹](/en/docs/networking)을 참고하세요.

## 서드파티 소프트웨어

Rediacc는 k3s를 비롯한 여러 서드파티 바이너리를 함께 제공합니다. 버전, 라이선스, 소스 URL을 출력하려면 다음을 실행하세요.

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## 관련 문서

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes 클러스터](/en/docs/kubernetes-clusters)
- [아키텍처](/en/docs/architecture)
