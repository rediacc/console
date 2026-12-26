---
title: "보안 모델: 승인, 키 변경, 복구"
description: "패스키 역할, 위험한 명령이 승인되는 방식, 조직 키가 바뀔 때 일어나는 일, 복구 가능한 것."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ko
sourceHash: "ed66a23f2d519ccb"
sourceCommit: "5bbb7a8901ea687511414fefd623064bf57d00b6"
---

# 보안 모델: 승인, 키 변경, 복구

이 페이지는 잠금 해제와 승인에 쓰이는 패스키, 위험한 명령의 승인 모드, 키 변경, 복구를 다룹니다. 전체 모델은 [보안 모델](/ko/docs/security-model)에 있습니다.

## 패스키 역할

| 역할 | 패스키 | 용도 |
|---|---|---|
| 잠금 해제 키 | PRF를 지원하는 패스키: 보안 키, 휴대폰, iCloud 키체인, Google 비밀번호 관리자, 1Password | 구성을 엽니다 |
| 승인 키 | Bitwarden을 포함한 모든 패스키 | 승인에 서명합니다. 구성을 열지는 않습니다 |

잠금을 해제할 수 있는 패스키 하나가 기본적으로 두 역할을 모두 맡습니다. 구성원이나 조직은 별도의 승인 키를 요구할 수 있습니다. 구성원은 각자 복구 코드와 두 번째 잠금 해제 키를 보관합니다.

## 승인

- **안전 모드(기본값).** 위험한 명령마다 한 번 탭합니다. 각 승인은 정확히 그 명령에만 서명하며 한 번만 유효합니다.
- **위험 허용.** 조직이 켭니다(기본값은 꺼짐). 구성원은 15분에서 8시간 동안 켤 수 있고, 켜져 있는 동안 배너가 표시되며, 구성이 잠기면 끝납니다.
- **적용되지 않는 경우.** 그랜드 리포지터리와 리포지터리 전체 삭제는 위험 허용이 켜져 있는 동안에도 묻고, 위험 허용은 AI가 제안하는 명령에는 적용되지 않습니다. AI는 일부 단계 전에는 먼저 묻고, 다른 단계는 묻지 않고 실행할 수 있습니다.
- **예약된 루틴.** 보안 점검, 백업, 상태 점검은 관리자가 미리 승인한 수정 유형만, 승인된 머신과 리포지터리에서 적용합니다. 그 밖의 것은 사람을 기다립니다.

## 패스키를 요청하는 명령

웹 콘솔에서 다음 명령은 패스키를 요청합니다. 그 밖의 모든 명령은 패스키 없이 실행됩니다. 미리보기(`--dry-run`, 또는 `--apply`를 지정하기 전까지 미리보기만 하는 명령)는 아무것도 바꾸지 않으며 패스키가 필요하지 않습니다.

| 영역 | 명령 |
|---|---|
| 리포지터리 | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| 백업 | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| 머신 | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| 클러스터와 데이터스토어 | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| 구성과 보관함 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| 기타 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

일부 명령은 특정한 경우에만 요청합니다.

- **사본이 아닌 원본 리포지터리에서 실행할 때:** `repo merge`, `repo pull`.
- **머신을 구매하는 옵션을 사용할 때:** `repo push --provision`, `repo migrate --provision`.
- **데이터를 폐기하는 옵션을 사용할 때:** `ops up --discard-snapshots`, `ops up --discard-disks`.
- **머신에 처음 로그인하기 위한 암호를 사용할 때:** `machine add --password`.

이 목록은 명령이 어떻게 확인되는지를 알려 주며, 모든 명령을 웹 콘솔에서 실행할 수 있다는 뜻은 아닙니다.

## 키 변경

조직 키를 바꾸면 네 가지 효과가 있습니다.

1. 관리자가 코드를 비교한 현재 구성원은 모두 새 키를 받습니다.
2. 모든 구성과 그 기록의 키가 교체됩니다.
3. 서버 자체의 시크릿이 교체됩니다.
4. 제거된 구성원은 아무것도 받지 못합니다.

두 코드를 전화나 대면으로 비교합니다. 관리자는 각 구성원의 코드를 입력하고, 각 구성원은 새 키를 사용하기 전에 보관함 코드를 입력합니다. 서버는 두 코드 모두 표시하지 않습니다. 대신 조직은 키 변경 후 모든 구성원을 다시 초대할 수도 있습니다.

## 복구 가능한 것

![잠금 해제 및 복구 경로](/img/security-unlock-recovery.svg)

| 상황 | 복구 |
|---|---|
| 기기 분실 | 두 번째 잠금 해제 키로 잠금을 해제한 뒤 교체 키를 추가 |
| 잠금 해제 키 모두 분실 | 복구 키트로 잠금을 해제한 뒤 새 잠금 해제 키를 등록 |
| 키트 분실 | 사용 가능한 잠금 해제 키로 다시 생성. 예전 출력본은 쓸 수 없게 됨 |
| 모두 분실 | 소유자나 관리자가 구성원을 다시 추가 |
| 마지막 키 보유자가 모두 분실 | 복구할 수 없음. 그래서 두 번째 잠금 해제 키와 두 번째 키 보유자를 요청함 |
| 구성원 제거 | 그 구성원의 키와 토큰이 즉시 사라짐 |

키 보유자가 두 명 미만이 되고 복구 코드도 없게 되는 잠금 해제 키 삭제, 구성원 제거, 구성원 탈퇴는 서버가 거부합니다.

## 관련 문서

- [보안 모델](/ko/docs/security-model)
- [보안 권고](/ko/docs/security-advisories#approvals)
- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
