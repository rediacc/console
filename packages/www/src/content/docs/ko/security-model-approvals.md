---
title: "보안 모델: 승인, 키 변경, 복구"
description: "일부 명령에서 패스키 탭을 요청하는 이유, 최대 8시간 동안 허용하는 방법, 키를 바꾸면 생기는 일, 복구할 수 있는 것."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: ko
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# 보안 모델: 승인, 키 변경, 복구

이 페이지는 잠금 해제와 승인에 쓰이는 패스키, 위험한 명령의 승인 모드, 키 변경, 복구를 다룹니다. 전체 모델은 [보안 모델](/ko/docs/security-model)에 있습니다.

## 패스키 역할

| 역할 | 패스키 | 용도 |
|---|---|---|
| 잠금 해제 키 | PRF를 지원하는 패스키: 보안 키, 휴대폰, iCloud 키체인, Google 비밀번호 관리자, 1Password | 구성을 엽니다 |
| 승인 키 | Bitwarden을 포함한 모든 패스키 | 승인에 서명합니다. 구성을 열지는 않습니다 |

잠금을 해제할 수 있는 패스키 하나가 기본적으로 두 역할을 모두 맡습니다. 구성원이나 조직은 별도의 승인 키를 요구할 수 있습니다. 구성원은 각자 복구 코드를 보관합니다. 다른 기기에 별도의 승인 키를 두는 것을 권장합니다.

## 승인

- **안전 모드(기본값).** 위험한 명령마다 한 번 탭합니다. 각 승인은 정확히 그 명령에만 서명하며 한 번만 유효합니다.
- **위험 허용.** 조직이 켭니다(기본값은 꺼짐). 구성원은 15분에서 8시간 동안 켤 수 있습니다. 그 시간 동안에는 아래의 예외를 제외하고 위험한 명령이 탭 없이 실행됩니다. 켜져 있는 동안 배너가 표시되며, 구성이 잠기면 끝납니다.
- **적용되지 않는 경우.** 그랜드 리포지터리와 리포지터리 전체 삭제는 위험 허용이 켜져 있는 동안에도 묻고, 위험 허용은 AI가 제안하는 명령에는 적용되지 않습니다. AI는 일부 단계 전에는 먼저 묻고, 다른 단계는 묻지 않고 실행할 수 있습니다.
- **예약된 루틴.** 보안 점검, 백업, 상태 점검은 관리자가 미리 승인한 수정 유형만, 승인된 머신과 리포지터리에서 적용합니다. 그 밖의 것은 사람을 기다립니다.

## 패스키를 요청하는 명령

웹 콘솔에서 다음 명령은 패스키를 요청합니다. 그 밖의 모든 명령은 패스키 없이 실행됩니다. 미리보기(`--dry-run`, 또는 `--apply`를 지정하기 전까지 미리보기만 하는 명령)는 아무것도 바꾸지 않으며 패스키가 필요하지 않습니다.

| 영역 | 명령 |
|---|---|
| 리포지터리 | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| 백업 | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| 머신 | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| 클러스터와 데이터스토어 | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| 구성과 보관함 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| 기타 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

일부 명령은 특정한 경우에만 요청합니다.

- **사본이 아닌 원본 리포지터리에서 실행할 때:** `repo merge`, `repo pull`.
- **머신을 구매하는 옵션을 사용할 때:** `repo push --provision`, `repo migrate --provision`.
- **데이터를 폐기하는 옵션을 사용할 때:** `ops up --discard-snapshots`, `ops up --discard-disks`.
- **머신 명령이 더 많은 작업을 하게 하는 옵션을 사용할 때:** `machine repair --with-backup`, `machine repair --window-override`, `machine restart-services --include-docker`.
- **머신에 처음 로그인하기 위한 암호를 사용할 때:** `machine add --password`.

이 목록은 명령이 어떻게 확인되는지를 알려 주며, 모든 명령을 웹 콘솔에서 실행할 수 있다는 뜻은 아닙니다.

### 터미널의 rdc

조직은 터미널에서도 `rdc`가 패스키를 요청하도록 할 수 있습니다. 스위치는 조직 보안 페이지의 **터미널에서 패스키 요청하기**입니다. 버전 5.0.0부터 생성된 조직은 켜진 상태로 시작하고, 그 전에 생성된 조직은 꺼진 상태로 시작합니다. 소유자나 관리자는 신원을 확인한 뒤 켜고, 패스키로 끕니다.

스위치가 켜져 있는 동안:

- `rdc`는 웹 콘솔과 같은 명령에서 패스키를 요청하며, 명령이 시크릿을 표시할 때(`--reveal`)나 머신 시크릿으로 구성을 연결할 때(`vault enable --machine-secret`)도 요청합니다.
- `rdc`는 링크와 일치 코드를 출력합니다. 브라우저나 휴대폰에서 링크를 열고, 코드를 비교한 뒤 패스키로 확인하세요. 그러면 명령이 계속 진행됩니다.
- 보관함에서 가져온 구성만 요청합니다. 컴퓨터에 있는 파일일 뿐인 구성은 절대 요청하지 않습니다.
- 스크립트, 예약 작업, 머신 시크릿으로 연결된 컴퓨터는 응답할 사람이 없으므로 이러한 명령을 실행할 수 없습니다. `rdc`는 오류를 내고 즉시 중지합니다. 이들에게 남은 방법은 조직 전체에서 스위치를 끄는 것 하나뿐입니다.
- 패스키가 없는 사람에게는 즉시 오류가 표시됩니다. 보관함 페이지에서 패스키를 추가하고 명령을 다시 실행합니다. 조직의 소유자가 한 명뿐이고 그 사람에게 패스키가 없는 경우에도 먼저 똑같이 해야 하며, 스위치를 끄려는 경우에도 마찬가지입니다.

이 스위치는 실수를 막아 줍니다. 도난당한 기기를 가진 사람은 막지 못합니다. 5.0.0보다 낮은 버전의 `rdc`는 묻지 않으며, 변조된 rdc는 이 질문을 빼 버릴 수 있기 때문입니다. 디스크 암호화와 화면 잠금으로 기기를 보호하고, 분실한 기기는 즉시 제거하세요.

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
| 잠금 해제 키 분실, 별도의 승인 키가 있음 | 복구 키트로 잠금을 해제하고 승인 키로 분실한 키를 삭제한 뒤 새 잠금 해제 키를 추가 |
| 잠금 해제 키 분실, 승인 키가 없음 | 복구 키트로 잠금을 해제하고 **키 슬롯** 페이지에서 키 분실을 신고. 3~7일 뒤에 삭제할 수 있으며, 그다음 새 잠금 해제 키를 추가 |
| 키트 분실 | 사용 가능한 잠금 해제 키로 다시 생성. 예전 출력본은 쓸 수 없게 됨 |
| 모두 분실 | 소유자나 관리자가 구성원을 다시 추가 |
| 마지막 키 보유자가 모두 분실 | 복구할 수 없음. 그래서 복구 키트와 두 번째 키 보유자를 요청함 |
| 구성원 제거 | 그 구성원의 키와 토큰이 즉시 사라짐 |

키 보유자가 두 명 미만이 되고 복구 코드도 없게 되는 잠금 해제 키 삭제, 구성원 제거, 구성원 탈퇴는 서버가 거부합니다.

## 관련 문서

- [보안 모델](/ko/docs/security-model)
- [보안 권고](/ko/docs/security-advisories#approvals)
- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
