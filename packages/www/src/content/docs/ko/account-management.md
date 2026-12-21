---
title: 계정 관리
description: Rediacc의 조직, 구성원, 역할, 팀.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: ko
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# 계정 관리

계정을 등록하면 조직이 자동으로 만들어집니다. 조직은 머신, 리포지토리, 구독, 그리고 함께 일하도록 초대한 사람들을 담는 최상위 컨테이너입니다. 계정 하나에 조직은 정확히 하나이며, 모든 팀과 리소스는 이 조직에 속합니다. 요금제, 결제, 라이선스는 [구독 및 라이선스](/en/docs/subscription-licensing)에서 다룹니다.

![Registration Flow](/img/account-registration-flow.svg)

## 조직

각 조직에는 고유한 이름(기본값은 소유자의 이메일), 구독, 그리고 모든 구성원이 자동으로 가입하는 기본 팀이 있습니다. 새 계정은 14일 체험으로 시작합니다. 가입 때 고른 데이터 리전은 바꿀 수 없으며, 포털의 리전 배지에서 확인할 수 있습니다. [데이터 리전](/en/docs/data-regions)을 참고하세요. Edge 채널 계정에는 사이드바에 Edge 배지가 표시됩니다. [릴리스 채널](/en/docs/release-channels)을 참고하세요.

## 플랜 한도

각 플랜은 구독에 포함되는 플로팅 라이선스 수와 그에 따른 한도를 정합니다. 플로팅 라이선스 하나로 한 번에 머신 한 대를 활성화할 수 있습니다. 머신이 집계되는 방식은 [머신 슬롯과 클러스터](/en/docs/subscription-licensing-slots)를 참고하세요.

| 플랜 | 플로팅 라이선스 | 라이선스당 머신 수 | 리포지토리 크기 (GB) | 월별 설정 횟수 | 사용자 | 리포지토리 | 머신당 CPU | 라이선스당 월 가격 (USD) |
|---|---|---|---|---|---|---|---|---|
| 무료 라이선스 | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 무료 |
| 무료 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 무료 |
| Professional | 1~{{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1~{{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 제한 없음 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 이상 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 제한 없음 | 제한 없음 | 제한 없음 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterprise의 리포지토리 크기와 월별 설정 횟수는 기본값이며, Enterprise 견적에서 늘릴 수 있습니다.

## 구성원과 역할

![Role Hierarchy](/img/account-role-hierarchy.svg)

| 역할 | 권한 |
|---|---|
| Owner | 전체 제어: 결제, 소유권 이전, 모든 구성원과 팀 |
| Admin | 구성원 초대 및 제거, 팀 관리, API 토큰 폐기 |
| Member | 조직 데이터 열람, API 토큰 생성, 배정된 팀 사용 |

결제는 소유자만 관리합니다. 요금제 시작, 결제 수단 변경, 업그레이드, 해지가 모두 해당합니다. 해지하면 계정은 무료 플랜으로 내려갑니다.

### 구성원 초대

1. 포털에서 **Organization > Members**를 엽니다.
2. **Invite**를 선택하고 업무용 이메일을 입력합니다.
3. 초대장을 보냅니다. 수락할 때까지 대기 상태로 남습니다.

대기 중인 초대도 요금제의 사용자 한도에 포함됩니다. 구성원을 제거하면 그 사람의 API 토큰과 구성 스토리지 토큰이 즉시 폐기됩니다.

## 팀

팀은 조직 안에서 리소스의 범위를 나눕니다. 모든 조직은 기본 팀 하나로 시작합니다.

![Team Structure](/img/account-team-structure.svg)

| 팀 역할 | 권한 |
|---|---|
| Team Admin | 팀 구성원 추가 및 제거 |
| Member | 팀의 리소스 사용 |

조직 소유자와 관리자는 구성원이 아니어도 모든 팀에 접근할 수 있습니다.

## 관련 문서

- [계정 보안 및 API](/en/docs/account-security)
- [구독 및 라이선스](/en/docs/subscription-licensing)
- [위임 인증서](/en/docs/license-chain-delegation)
- [포털 공지와 이메일 알림](/en/docs/portal-notifications)
