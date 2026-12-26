---
title: 문의, 피드백, 뉴스레터 관리
description: 루트 관리자가 문의 메시지, CLI 피드백 보고서, 뉴스레터 구독자, 리드 마그넷 다운로드를 검토하는 방법.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: ko
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 문의, 피드백, 뉴스레터 관리

**/account/admin** 아래의 이 루트 전용 페이지들은 방문자와 사용자가 보낸 내용을 모아 보여 줍니다.

## 문의

| 페이지 | 경로 | 용도 |
|---|---|---|
| 개요 | `/account/admin/contact` | 문의 양식 제출 수: 전체, 최근 7일, 주제별 |
| 제출 내역 | `/account/admin/contact/submissions` | 이름, 주제, 출처, 언어가 있는 각 메시지. 상태(new, read, replied, archived)와 주제로 필터링하고, 상태를 지정하거나 메시지를 삭제할 수 있습니다 |

## 피드백

피드백은 `rdc feedback` 명령에서 들어옵니다.

| 페이지 | 경로 | 용도 |
|---|---|---|
| 개요 | `/account/admin/feedback` | 고유 핑거프린트 수와 전체 발생 횟수, 보고서 링크 |
| 보고서 | `/account/admin/feedback/reports` | 핑거프린트별로 묶은 보고서. 명령, 오류, 발생 횟수, 보고자, 조직, 버전, 처음과 마지막 확인 시점이 표시됩니다. 여기서 그룹의 상태를 바꿉니다. 해결된 그룹에는 수정이 들어간 버전이 기록됩니다 |

## 뉴스레터

| 페이지 | 경로 | 용도 |
|---|---|---|
| 성장 | `/account/admin/newsletter` | 출처별 구독자, 전환율, 리드 마그넷 다운로드 |
| 구독자 | `/account/admin/newsletter/subscribers` | 출처, 언어, 상태(pending, confirmed, unsubscribed)가 있는 구독자. 상태나 출처로 필터링하고 구독자를 삭제할 수 있습니다 |
| 리드 마그넷 | `/account/admin/newsletter/lead-magnets` | 가입 후 이용하는 웹사이트 자료의 다운로드 내역(자료와 날짜 포함) |

## 관련 문서

- [관리자 포털](/ko/docs/admin-portal)
- [파트너 관리](/ko/docs/admin-portal-partners)
