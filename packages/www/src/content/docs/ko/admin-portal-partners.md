---
title: 파트너 관리
description: 루트 관리자가 파트너, 신청, 딜, 견적, 인증서, 시험, 평가 라이선스를 관리하는 방법.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: ko
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 파트너 관리

**/account/admin** 아래의 이 루트 전용 페이지들은 파트너 프로그램을 운영합니다. 파트너 쪽은 [파트너 포털](/en/docs/partner-portal)에 설명되어 있습니다.

## 파트너와 신청

| 페이지 | 경로 | 용도 |
|---|---|---|
| 파트너 | `/account/admin/partners` | 활성 파트너 명단(회사, 등급, 가입일). 등급과 상태로 필터링 |
| 파트너 상세 | `/account/admin/partners/:id` | **Update tier**, 정지와 재활성화, 공개 디렉터리 등재 승인, 평가 한도 재정의, 규정 준수 체크리스트, 구성원, 인증서, 딜 |
| 신청 | `/account/admin/partner-applications` | 가입 요청 대기열. **Review**는 세부 정보를 보여 줍니다. **Approve**는 파트너 조직을 만들고 로그인 링크를 이메일로 보냅니다. **Reject**에는 신청자에게 보이는 사유가 필요합니다 |

Silver 이상 등급이 유효한 인증서 두 개를 갖추지 못하면 실제 적용 등급은 Registered로 내려갑니다.

## 딜과 견적

| 페이지 | 경로 | 용도 |
|---|---|---|
| 딜 | `/account/admin/partner-deals` | 등록 딜 대기열. 둘 이상의 파트너가 등록한 도메인은 충돌로 표시됩니다. **Approve**는 90일 보호 기간을 시작합니다. **Reject**에는 사유가 필요합니다. 발행된 견적에는 부여 상태가 표시되며, 필요하면 **Grant manually**를 사용합니다 |
| 견적 | `/account/admin/partner-quotes` | 파트너 전체에서 발행된 견적(고객, 총 계약 금액, 마진, 유효 기간). 파트너와 라이선스 부여 여부로 필터링 |
| 견적 상세 | `/account/admin/partner-quotes/:id` | 제안 요약, 파트너 수익 구조, 연결된 딜과 고객 |

견적 상세 페이지에서 **Record payment and grant license**는 결제가 도착한 뒤 고객의 구독을 견적의 에디션으로 업그레이드합니다. 부여는 되돌릴 수 없으며, 활성 평가 라이선스는 대체됩니다.

## 인증

| 페이지 | 경로 | 용도 |
|---|---|---|
| 문제 은행 | `/account/admin/question-bank` | 트랙, 주제, 난이도별로 시험 문제를 만들고 편집합니다(선택지, 정답, 해설 포함). **Deactivate**는 새 시험에서 문제를 빼고 이전 응시 기록은 계속 확인할 수 있게 합니다 |
| 인증서 | `/account/admin/certificates` | 파트너 전체의 인증(파트너별 필터링 가능). **Revoke**는 인증서를 즉시 박탈합니다 |
| 카탈로그 버전 | `/account/admin/catalog-versions` | 게시된 오퍼 빌더 카탈로그. **View**는 버전을 보여 줍니다. 새 버전은 JSON을 붙여 넣어 게시하며, 저장하기 전에 검증됩니다 |

## 평가 감독

**/account/admin/evals** 페이지에는 파트너가 발행한 평가 라이선스가 파트너, 고객, 요금제, 발행일, 만료일과 함께 나열됩니다. 상태와 7일 안에 만료되는 라이선스로 필터링할 수 있습니다. **Revoke**는 평가를 끝내고, 고객의 체험 구독을 정지하고, 파트너의 평가 슬롯 하나를 비웁니다.

## 관련 문서

- [관리자 포털](/en/docs/admin-portal)
- [파트너 포털](/en/docs/partner-portal)
