---
title: 파트너 고객, 딜, 오퍼
description: 파트너가 고객과 평가 라이선스를 관리하고, 딜을 등록하고, 고객 오퍼를 만드는 방법.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: ko
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 파트너 고객, 딜, 오퍼

**/account/partner** 아래의 이 페이지들은 파트너의 영업 업무를 다룹니다. 고객, 평가, 등록된 딜, 오퍼입니다.

## 고객

**/account/partner/customers** 페이지에는 파트너가 관리하는 조직이 나열되며 회사나 담당자로 검색할 수 있습니다.

1. **Add customer**를 선택하고 회사, 담당자 이름, 선택적으로 담당자 이메일을 입력합니다.
2. 추가해도 이메일은 가지 않습니다. 첫 오퍼가 발행될 때 담당자가 로그인 링크를 받습니다.
3. 빠진 담당자 이메일은 목록에서 한 번 추가할 수 있습니다.

고객은 하나의 파트너에게만 속합니다.

## 평가 라이선스

**/account/partner/customers/:id**의 고객 페이지에는 담당자 정보와 평가 라이선스가 표시됩니다.

- **Send login link**는 고객에게 로그인 링크를 이메일로 보냅니다.
- **Issue eval license**는 최대치까지 지정한 일수 동안의 평가를 만듭니다. 고객마다 활성 라이선스는 하나이며, 파트너에게는 동시에 가질 수 있는 수의 한도가 있습니다.
- 각 라이선스는 내려받거나, 이메일로 다시 보내거나, 폐기할 수 있습니다. 폐기하면 고객의 접근이 끝납니다.

고객은 [구독 및 라이선스](/en/docs/subscription-licensing)에 설명된 Trials 탭에서 평가를 봅니다.

## 딜

딜을 등록하면 승인된 시점부터 90일 동안 해당 기회에 대한 파트너의 마진이 보호됩니다.

1. **/account/partner/deals/new**를 엽니다.
2. 기존 고객을 고르거나 새 고객(회사와 도메인)을 입력합니다.
3. 금액과 통화, 충분히 먼 예상 마감일, 설명을 입력합니다. 갱신은 새 딜로 등록할 수 없습니다.
4. 승인을 위해 제출합니다.

**/account/partner/deals**의 목록에는 번호, 고객, 금액, 상태, 보호 기간이 표시되며 상태로 필터링할 수 있습니다. **/account/partner/deals/:id**의 딜 페이지에는 설명, 상태 타임라인, 보호 기간, 연결된 오퍼가 표시됩니다. 딜이 승인되어 있고 보호 기간 안에 있는 동안에는 연결된 오퍼에 등록 딜 할인이 적용됩니다. **Mark won**과 **Mark lost**는 보호 기간이 열려 있는 동안에만 동작합니다.

## 오퍼

**/account/partner/offers** 페이지에는 고객 제안이 견적 번호, 상태, 마지막 업데이트와 함께 나열됩니다. **New offer**는 이름과 고객을 받습니다. 행은 열거나, 복제하거나, 발행된 뒤에는 보관하거나, 초안일 때는 삭제할 수 있습니다.

**/account/partner/offers/:id**의 빌더에는 설정, 용량, 기능, 교육, 지원, 마이그레이션, 복구, 보안, 잠금 해제, 할인 섹션이 있으며, `/account/partner/offers/:id/:section`으로 섹션 하나를 엽니다. 편집 내용은 자동 저장되고, 등록된 딜은 할인 섹션에서 연결합니다. **Issue quote**는 스냅샷을 고정하고, 견적 번호를 부여하며, 오퍼를 읽기 전용으로 만듭니다.

**/account/partner/offers/:id/proposal**의 제안서는 고객에게 보이는 화면입니다. **Download PDF**는 보낼 문서를 만듭니다.

## 관련 문서

- [파트너 포털](/en/docs/partner-portal)
- [파트너 관리](/en/docs/admin-portal-partners)
