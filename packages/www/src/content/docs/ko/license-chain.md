---
title: "라이선스 체인과 위임"
description: "Rediacc가 라이선스 발급을 변조 감지형으로 만드는 방식과, 온프레미스 배포에서 위임된 서명이 동작하는 방식."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: ko
sourceHash: "b022967ff67ec012"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# 라이선스 체인과 위임

계정 서버가 발급하는 모든 라이선스는 추가 전용 원장에 기록되며, 각 항목은 암호학적으로 바로 앞 항목과 연결됩니다. 변조, 재생, 라이선스 공유를 머신 자체에서 탐지할 수 있습니다. 온프레미스 배포는 여기에 위임 인증서를 더해, 로컬 서버가 구독 한도 안에서 라이선스에 서명하게 합니다.

## 체인이 막아 주는 것

- **건너뛰거나 순서가 바뀐 항목.** 시퀀스 번호는 구독마다 단조 증가합니다.
- **수정된 이력.** 각 항목은 앞의 모든 항목에 묶이므로, 과거 라이선스를 바꾸면 그 뒤의 모든 항목이 무효가 됩니다.
- **서버 롤백.** 각 서버의 Rediacc 에이전트는 리포지터리마다 본 가장 높은 시퀀스를 기억하므로, 과거로 돌아간 서버는 거부됩니다.

머신은 이 검사 중 하나라도 실패하는 라이선스를 거부하고 이유를 보고합니다. 이미 설치된 라이선스를 다시 검증하는 것은 받아들여지므로 리포지터리는 항상 정상적으로 시작됩니다.

## 머신이 검사하는 것

| 검사 | 실패의 의미 |
|---|---|
| 서명이 유효함 | 라이선스가 위조되었거나 변경됨 |
| 시퀀스가 마지막으로 본 것보다 낮지 않음 | 서버가 체인을 롤백함 |
| 반복된 시퀀스가 같은 체인 해시를 가짐 | 갈라진 체인이 번호를 재사용함 |
| 체인 해시가 라이선스 내용과 일치함 | 체인 항목이 수정됨 |

전체 수준에서 검증하는 작업만 기록된 체인 상태를 읽거나 진행시킵니다. 리포지터리를 시작하는 것은 이를 옮기지 않습니다. [각 작업에 필요한 것](/en/docs/subscription-licensing-operations)을 참고하세요.

## 라이선스 발급과 갱신 방식

워크스테이션이 인증된 상태에서 라이선스를 요청하면, 서버가 다음 시퀀스 번호로 서명합니다. 갱신은 계정 자격 증명이 없는 머신에서 실행되며, 설치된 라이선스 자체가 자격의 증거입니다. 갱신은 리포지터리 ID를 유지하고 새 유효 기간을 받습니다. 머신 수 때문에 갱신이 거부되는 일은 없습니다. [머신의 라이선스 갱신](/en/docs/subscription-licensing-renewal)을 참고하세요.

갱신은 다음 코드 중 하나로 거부될 수 있습니다. 거부는 설치된 라이선스를 건드리지 않습니다.

| 코드 | 의미 |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | 서명이나 체인 해시가 서버의 기록과 일치하지 않음 |
| `INVALID_LICENSE_PAYLOAD` | 라이선스 형식이 잘못됨 |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | 첨부된 위임 인증서가 실패했거나, 만료되었거나, 폐기됨 |
| `LICENSE_IDENTITY_MISMATCH` | 머신이 라이선스를 받은 머신이 아니며 40일 유예가 지남 |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | 구독에 조치가 필요함 |
| `MACHINE_REMOVED` | 머신이 계정에서 제거되었습니다. [갱신이 거부되는 이유](/ko/docs/subscription-licensing-renewal#why-a-renewal-is-refused)를 참고하세요 |
| `REPO_GUID_OWNERSHIP_CONFLICT` | 리포지터리가 다른 구독에 속함 |
| `LICENSE_RENEWAL_FAILED` | 그 밖의 모든 실패 |

## 온프레미스를 위한 위임

온프레미스 서버는 상위 계정 서버의 위임 인증서로 허가된 자체 키로 라이선스에 서명합니다. Rediacc 에이전트는 두 수준을 모두 검증합니다. 인증서를 Rediacc에 대해, 그리고 라이선스를 인증서에 대해 검증합니다. 머신은 인증서의 요금제, 리포지터리 크기 또는 총 발급 횟수를 넘는 라이선스와 인증서가 만료된 뒤에 사용되는 라이선스를 거부합니다. 머신 수와 월간 발급 횟수는 온프레미스 서버가 직접 셉니다. 구독마다 활성 인증서는 하나이며, 고객은 포털의 **/account/delegation-certs**에서 이를 관리합니다.

유효 기간, 요금제 기본값, 활성 인증서 하나 강제, 포털 워크플로는 [위임 인증서](/en/docs/license-chain-delegation)에 있습니다. 오프라인 갱신, 포크 탐지, 감사는 [에어갭 갱신과 감사](/en/docs/license-chain-air-gapped)에 있습니다.

## 관련 문서

- [위임 인증서](/en/docs/license-chain-delegation)
- [에어갭 갱신과 감사](/en/docs/license-chain-air-gapped)
- [온프레미스 설치](/en/docs/on-premise)
- [구독 및 라이선스](/en/docs/subscription-licensing)
- [릴리스 채널](/en/docs/release-channels)
