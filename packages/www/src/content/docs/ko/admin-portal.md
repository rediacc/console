---
title: 관리자 포털
description: 대시보드와 구독부터 고객, AI 크레딧, 청구서까지 Rediacc 관리자 포털의 루트 전용 페이지의 용도.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: ko
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 관리자 포털

관리자 포털은 **/account/admin** 아래에 있는, 웹 포털의 루트 전용 부분입니다. 계정 서버의 운영자를 위한 것으로, 호스팅 서비스에서는 Rediacc이고, 같은 페이지를 제공하는 온프레미스 배포에서는 배포의 루트입니다. 고객과 파트너에게는 보이지 않습니다. 이 페이지는 설치, 구독, 고객 관리를 다룹니다. 파트너 관리와 문의, 피드백, 뉴스레터 페이지는 각각 자체 페이지가 있습니다.

## 설치와 구독

| 페이지 | 경로 | 용도 |
|---|---|---|
| 대시보드 | `/account/admin` | 고객, 구독, 머신, 요금제와 상태별 구독, 최근 머신 활성화. 서비스 상태를 확인하는 첫 번째 화면 |
| 활동 | `/account/admin/activity` | 설치 전체의 이벤트 로그. 범주, 유형, 고객 ID, 구독 ID로 필터링하고 이벤트의 **View details**를 엽니다 |
| 구독 | `/account/admin/subscriptions` | 고객, 요금제, 상태, 머신 수, 만료일이 있는 모든 구독. 검색, 필터, **View**, **Create New**, 삭제 |
| 새 구독 | `/account/admin/subscriptions/new` | 결제 흐름 밖에서 성사된 거래를 위해 구독을 직접 발급: 고객 이메일 또는 ID, 유형(구독, 체험, 영구), 최대 활성화 수, 선택적 만료일 |
| 구독 상세 | `/account/admin/subscriptions/:id` | 요금제, 기능, 리소스 한도, 월별 발급 카운터, 마지막 체크인이 있는 활성화된 머신. **Edit**은 한도를 바꾸고 **Delete**는 구독을 제거합니다 |

## 고객과 지원

**/account/admin/customers/:id**의 고객 페이지에는 등록 정보, 역할, 구독이 표시됩니다. **Unlock Account**는 로그인 잠금을 풀어 줍니다. 콘솔 감사 설정은 요금제와 관계없이 지정한 날짜부터 고객의 감사 기록을 볼 수 있게 합니다.

**/account/admin/name-changes** 페이지는 구성원의 표시 이름 요청을 검토합니다. **Approve**는 이름을 즉시 적용합니다. **Reject**에는 구성원에게 보이는 메모가 필요합니다.

## AI 크레딧

**/account/admin/ai-credits** 페이지는 Rediacc AI 서비스를 제어합니다.

1. 전역 스위치로 모든 조직의 AI를 일시 중지하거나 재개합니다.
2. 조직별로 잔액을 확인하고 **Block AI** 또는 **Unblock AI**를 사용합니다.
3. **Grant credits**를 선택해 금액, 결제 참조, 개월 수 단위의 만료일이 있는 크레딧 묶음을 추가합니다. 묶음은 환불할 수 있습니다.

## 청구서

**/account/admin/invoices** 페이지는 모든 고객의 청구서를 보관하며 청구서 수, 결제된 청구서, 매출을 보여 줍니다. 청구서 번호로 검색하고, 상태(paid, open, void, uncollectible)로 필터링하고, **Regenerate PDF**로 문서를 다시 만듭니다.

## 루트 API 토큰

**/account/admin/root-tokens** 페이지는 TOTP 세션 뒤에서 묶인 IP 하나로 루트로 동작하는 에이전트를 위한 루트 범위 토큰을 발급합니다.

1. 이름과 일 단위 만료일을 입력하고 토큰을 만듭니다.
2. 시크릿을 복사합니다. 한 번만 표시됩니다.
3. 사용 중인 토큰 수 한도에 도달했다면 다른 토큰을 발급하기 전에 사용하지 않은 토큰을 폐기합니다.

표에는 묶인 IP, 마지막 사용, 만료일이 표시되며 **Revoke**는 토큰을 끝냅니다.

## 관련 문서

- [파트너 관리](/en/docs/admin-portal-partners)
- [문의, 피드백, 뉴스레터 관리](/en/docs/admin-portal-inbox)
- [라이선스 체인과 위임](/en/docs/license-chain)
- [온프레미스 설치](/en/docs/on-premise)
- [보안 인시던트 대응](/en/docs/security-incident-response)
- [구성 스토리지](/en/docs/config-storage)
