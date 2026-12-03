---
title: 활동, 세션, 설정
description: 로그인 세션과 계정 이벤트를 검토하고 프로필, 암호, 2단계 인증 설정을 관리합니다.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: ko
sourceHash: "37b34d57a766db0c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 활동, 세션, 설정

개인 보안은 포털의 두 페이지가 맡습니다. Activity는 누가 어디서 무엇을 했는지 보여 주고, Account settings에는 로그인 정보가 있습니다.

## 활동과 세션

**/account/activity**의 Activity 페이지에는 로그인된 모든 세션이 IP 주소와 기기와 함께 나열됩니다.

- **Revoke**는 세션 하나를 종료합니다.
- **Revoke other sessions**는 현재 세션을 뺀 나머지를 모두 종료합니다.

세션 아래에는 이벤트 기록이 있습니다. 유형 필터, 각 이벤트의 출처와 행위자, 전체 기록을 보는 **View details**가 있습니다.

기록에는 두 가지 범위가 있습니다. Personal은 구성원 본인의 이벤트만 보여 줍니다. Organization은 소유자와 관리자에게 모든 구성원의 이벤트를 보여 주며, 범위 선택기로 현재 팀이나 모든 팀으로 좁힐 수 있습니다.

## 계정 설정

**/account/settings**의 설정 대화상자에서 Account 탭에는 로그인 정보가 있습니다. 보안 요약에는 활성 세션 수와 최근 보안 이벤트가 표시되고, Activity로 가는 링크가 있습니다.

- **프로필.** 회사 이름과 계정 이메일입니다. 이메일을 바꾸면 메일로 확인합니다.
- **표시 이름.** 변경은 사유와 함께 제출하며, 관리자가 승인하면 적용됩니다. 대기 중이거나 거부된 요청에는 그 메모가 표시됩니다.
- **암호.** 현재 암호를 바꾸거나, 매직 링크로만 로그인하는 계정에 암호를 설정합니다.
- **2단계 인증.** 인증 앱을 켜거나, 인증 코드를 확인해서 끕니다.
- **피드백 보고서.** CLI의 실패 보고서를 조직 관리자와 공유할지, 그리고 Rediacc 문제로 실패가 일어났을 때 콘솔이 버그 보고서 전송을 제안할지 선택합니다.

## 관련 문서

- [계정 보안 및 API](/en/docs/account-security)
- [계정 관리](/en/docs/account-management)
