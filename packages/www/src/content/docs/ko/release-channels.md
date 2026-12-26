---
title: "릴리스 채널"
description: "Edge와 Stable의 차이, 그리고 어떤 채널을 쓸지."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: ko
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc는 **Stable**과 **Edge** 두 채널로 CLI 업데이트를 배포합니다. 두 채널은 같은 제품에 연결되므로 계정, 요금제, 한도는 어느 쪽이든 동일합니다. 채널의 차이는 릴리스가 설치본에 얼마나 빨리 도달하느냐뿐입니다.

## 채널 비교

| | Stable | Edge |
|---|---|---|
| **배포 주기** | Edge에서 7일간 검증 후 | main에 병합될 때마다 |
| **적합한 용도** | 프로덕션과 유료 워크로드 | 얼리 액세스와 평가 |
| **트레이드오프** | 새 기능이 최대 7일 늦게 도착 | 더 새롭지만 검증이 덜 된 코드 |
| **요금제, 한도, 계정, 데이터** | 동일 | 동일 |

기본값은 Edge입니다. 채널을 고르거나 구성에 이미 저장해 두지 않았다면 설치 스크립트와 `rdc update`가 Edge를 사용합니다. 프로덕션과 유료 워크로드는 Stable을 선택하세요. 중대한 핫픽스는 검증 기간을 기다리지 않고 Stable로 릴리스할 수 있습니다.

## 승격 방식

1. main에 병합되는 모든 변경은 즉시 Edge로 릴리스됩니다.
2. Edge에서 7일이 지나면 릴리스가 Stable로 승격됩니다.
3. 중대한 핫픽스는 두 채널에 동시에 나갈 수 있습니다.

따라서 Stable은 Edge보다 최대 7일 뒤처지며, 검증 기간 동안 회귀를 잡아 Stable에 닿기 전에 걸러 냅니다.

## 하나의 제품, 두 개의 채널

계정은 어느 채널을 실행하든 자신의 데이터 리전(`eu.rediacc.cloud`, `us.rediacc.cloud`, `asia.rediacc.cloud`)에 있습니다. 채널을 바꿔도 계정, 데이터, 구독에는 영향이 없습니다. [데이터 리전](/ko/docs/data-regions)을 참고하세요.

## 채널 전환

CLI는 설치할 때 고른 채널을 사용합니다. 채널별 설치 명령, 패키지 관리자 설정, Docker 태그는 [설치](/ko/docs/installation)에 있습니다. 설치된 CLI의 채널을 바꾸려면 다음과 같이 합니다.

```bash
rdc update --channel edge
rdc update --channel stable
```

## 버전 정책

배포의 루트 관리자는 **/account/admin/version-policy**에서 서비스가 받아들이는 가장 오래된 클라이언트 버전을 정합니다. 그래서 모든 설치본이 업데이트되기를 기다리지 않고 릴리스를 퇴역시킬 수 있습니다. 클라이언트 유형(CLI, 데스크톱, 웹)마다 자기 행이 있습니다.

1. **다음에 대한 정책 추가:** 옆에 있는, 클라이언트 유형 이름이 붙은 **추가**는 아직 행이 없는 유형의 새 행을 엽니다.
2. **Edit**에서 **Min Version**(이보다 낮으면 서비스가 클라이언트를 거부)과 **Warn Version**(이보다 낮으면 클라이언트에 업데이트하라고 안내)을 설정합니다.
3. **저장**, 또는 새 행의 **추가**는 변경을 시각과 변경한 관리자와 함께 기록합니다.

## 관련 문서

- [설치](/ko/docs/installation)
- [데이터 리전](/ko/docs/data-regions)
