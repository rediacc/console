---
title: "각 작업에 필요한 것"
description: "어떤 리포지터리 작업에 유효한 라이선스가 필요한지, 구독이 끝난 뒤에도 계속 동작하는 것, 라이선스 실패에서 복구하는 방법."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: ko
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# 각 작업에 필요한 것

리포지터리 라이선스는 리포지터리 하나를 머신 하나와 구독 하나에 묶습니다. 작업은 네 가지 수준 중 하나에서 검사되며, 그 수준이 만료된 라이선스나 만료된 구독이 무엇을 멈추는지 정합니다.

| 수준 | 작업 | 만료 검사 |
|---|---|---|
| 프로비저닝 | `repo create`, `repo fork`, `repo commit` | 예. 먼저 라이선스가 발급됨 |
| 전체 | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, 예약된 백업 | 예 |
| 운영 | `repo up`, `repo up --all`, `repo exec`, 재시작 시 자동 시작 | 아니요 |
| 없음 | `repo down`, `repo delete`, 목록과 읽기 전용 명령 | 라이선스 불필요 |

서명, 머신 바인딩, 리포지터리 바인딩은 모든 수준에서 강제됩니다. 운영 수준에서는 시간 창만 완화되므로, 만료된 라이선스가 리포지터리의 실행이나 종료를 막는 일은 없습니다.

플랜 한도를 넘은 머신에서는 새 작업을 할 수 없지만, 실행 중인 것은 계속 실행됩니다. [머신과 클러스터](/ko/docs/subscription-licensing-slots)를 참고하세요.

## 구독이 끝난 뒤

실행 중인 리포지터리는 계속 동작합니다. 그 밖의 모든 것에는 두 가지 규칙이 적용됩니다.

- **계정 서버가 필요한 작업**은 서버가 서명을 거부하므로 즉시 멈춥니다. `create`, `fork`와 모든 갱신입니다.
- **설치된 유효한 라이선스만 필요한 작업**은 완전히 만료될 때까지 계속됩니다. `resize`, `expand`, 백업 전송입니다. 리포지터리의 라이선스는 구독 종료일 60일 뒤에 완전히 만료됩니다. 포크의 라이선스는 최대 7일 유지되므로, 포크가 많은 머신은 [자체 갱신](/ko/docs/subscription-licensing-renewal)에 의존합니다.

따라서 만료된 구독은 머신 집합의 성장을 즉시, 기존 리포지터리의 성장은 60일 뒤에 멈춥니다.

## 오프라인 머신

검증은 머신에서 이루어지므로 실행 중인 명령에는 계정 서버 연결이 필요 없습니다. 서명 검증은 끌 수 없습니다. 만료된 라이선스는 `resize`나 `expand` 전에 워크스테이션에서, 또는 머신이 스스로 갱신해서 교체해야 합니다.

## VM 이동

머신 ID는 하드웨어 식별자에서 파생되며 공급자가 VM을 마이그레이션하면 바뀝니다. 라이선스는 머신 ID가 더 이상 일치하지 않아도 발급된 날부터 40일 동안 받아들여집니다. 그 기간 안에 갱신하면 라이선스가 새 ID에 묶입니다. 한 번도 결제한 적이 없는 조직의 무료로 제공되는 플랜에서는 이 유예 기간이 72시간입니다. 그 기간 안에는 리포지터리가 수동 단계 없이 계속 실행되며, 갱신 후에 옮겨진 머신은 [머신 수](/ko/docs/subscription-licensing-slots)에서 같은 머신으로 집계됩니다. `rdc machine status <machine> --system --licenses`로 확인하세요.

## 실패에서 복구

| 결과 | 동작 |
|---|---|
| `missing` | `rdc`가 필요하면 인증하고, 라이선스를 갱신하고, 한 번 재시도합니다. 새로 포크된 데이터스토어에서 처음 사용할 때는 정상 |
| `expired` | `rdc`가 라이선스를 갱신하고 한 번 재시도합니다 |
| `machine_mismatch` | 실패. 현재 머신에서 다시 발급하세요 |
| `repository_mismatch` | 실패. `rdc plan refresh`로 라이선스를 명시적으로 갱신하세요 |
| `identity_mismatch` | 실패. 리포지터리가 설치된 라이선스와 일치하지 않음. 예: 다른 데이터스토어에서 복사한 파일 |
| `invalid_signature`, `sequence_regression` | 무결성 문제로 실패 |
| `cert_expired` | 프로비저닝 수준과 전체 수준의 모든 작업이 실패하고, `repo up`과 자동 시작은 계속 동작. 위임 인증서를 갱신하세요 |
| `cert_invalid` | 실패. 위반된 한도를 바로잡은 뒤 인증서를 다시 발급하세요 |

실패하는 경우에는 계정의 갱신이나 발급 호출을 소모하지 않습니다.

## 관련 문서

- [구독 및 라이선스](/ko/docs/subscription-licensing)
- [라이선스 체인과 위임](/ko/docs/license-chain)
- [리포지터리](/ko/docs/repositories)
