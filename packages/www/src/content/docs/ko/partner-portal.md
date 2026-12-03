---
title: 파트너 포털
description: Rediacc 파트너 프로그램 가입, 파트너 팀과 프로필 관리, 인증 받기.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: ko
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 파트너 포털

파트너 포털은 **/account/partner** 아래에 있는, Rediacc 파트너 프로그램 구성원을 위한 웹 포털의 일부입니다. 프로그램 가입, 인증 받기, 고객과 평가 라이선스 관리, 딜 등록, 오퍼 작성을 다룹니다. 프로그램과 일반 계정에 모두 속한 사람은 로그인할 때 하나를 고르고 사이드바에서 전환할 수 있습니다. 프로그램 밖의 계정에는 파트너 접근이 필요하다는 안내가 표시됩니다. 고객, 딜, 오퍼는 [파트너 고객, 딜, 오퍼](/en/docs/partner-portal-customers)에 설명되어 있습니다.

## 프로그램 가입

1. 초대 이메일의 링크를 엽니다. **/account/partner/invite/accept**로 연결됩니다.
2. 링크가 파트너 조직에 가입시키고 포털로 이어집니다.

토큰이 없거나, 만료되었거나, 이미 사용된 링크는 설명을 보여 줍니다. 파트너 관리자가 새 초대를 보낼 수 있습니다.

## 대시보드, 팀, 프로필

| 페이지 | 경로 | 용도 |
|---|---|---|
| 대시보드 | `/account/partner` | 다음 등급의 요건이 있는 등급 진행 상황, 30일 안에 인증서가 만료될 때의 경고, 최근 딜, 성과, 드릴 연속 기록 |
| 팀 | `/account/partner/team` | 구성원과 대기 중인 초대. 파트너 관리자는 업무용 이메일로 **Invite member**, 구성원 **Remove**, 초대 **Cancel**을 할 수 있습니다. 다른 구성원은 목록만 봅니다 |
| 공개 프로필 | `/account/partner/profile` | 공개 Find a partner 디렉터리의 등재 정보. 등재는 옵트인입니다. 필드는 표시 이름, 설명, 로고 URL, 국가, 언어, 서비스입니다. **Save listing**이 저장합니다 |

관리자가 각 등재를 승인하며, 공개 필드를 바꾸면 다시 승인 대기로 돌아갑니다. 파트너 관리자만 편집할 수 있습니다.

## 인증 받기

1. **/account/partner/study**를 엽니다. 세 개의 트랙(영업, 기술, 클러스터링)은 모듈의 연속입니다.
2. 모듈을 엽니다. 레슨에는 상호작용 활동이 있으며, 모든 활동을 시도하면 **Mark complete**가 활성화됩니다.
3. 트랙의 모듈을 마치면 **Take the exam**이 다음 단계가 됩니다.
4. **/account/partner/exam/:track**을 열고 **Start exam**을 선택합니다. 시험은 30분에 20문항입니다. **Submit exam**이 채점합니다.
5. 10점 이상이면 통과하여 표준 인증서가 발급됩니다. 17점 이상이면 Pro 인증서가 발급됩니다. 불합격하면 결과 화면이 다시 볼 모듈을 추천합니다.

**/account/partner/drill**의 일일 드릴은 타이머 없이 하루 다섯 문제입니다. 틀려도 잃는 것이 없고, 각 답에 설명이 나오며, 요약에는 현재와 최장 연속 기록이 표시됩니다.

## 인증서

**/account/partner/certificates** 페이지는 인증서를 번호, 소지자, 트랙, 날짜, 상태와 함께 나열합니다. **Download PDF**는 하나를 저장하고, **Copy verification link**는 누구나 열 수 있는 링크를 줍니다. 갱신 날짜가 대시보드 경고를 일으킵니다.

**/account/verify**의 공개 페이지는 인증서 번호를 확인하며, **/account/verify/:certificateNumber**는 결과를 바로 엽니다. 로그인은 필요 없습니다. 소지자, 트랙, 프로그램, 상태, 날짜를 보여 주거나 번호를 찾을 수 없다고 알립니다.

## 영업 지원

**/account/partner/enablement**의 색인은 핵심 메시지와 가이드를 모아 둡니다. Rediacc란 무엇인가, 엘리베이터 피치, 핵심 기능, 첫 미팅 가이드, 반론 처리, 경쟁 포지셔닝, 솔루션 선택기, 제품과 서비스의 구분, 가격 설명입니다. 각 주제는 **/account/partner/enablement/:slug**에서 열립니다.

## 관련 문서

- [파트너 고객, 딜, 오퍼](/en/docs/partner-portal-customers)
- [파트너 관리](/en/docs/admin-portal-partners)
- [구독 및 라이선스](/en/docs/subscription-licensing)
