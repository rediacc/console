---
title: "ISO 27001 준수"
description: "Rediacc가 자산 관리, 암호화, 백업, 로깅, 네트워크 보안에 관한 ISO 27001 Annex A 통제와 어떻게 대응하는지."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: ko
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022는 정보 보안 관리 체계(ISMS)에 대한 국제 표준입니다. 참고: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc는 ISMS의 기술적 통제를 이루는 구성 요소 중 하나입니다. 모든 통제를 다루지는 않으며 조직을 인증해 주지도 않습니다. 아래 표는 Rediacc가 지원하는 통제를 대응시킨 것입니다.

## Annex A 매핑

2022년판은 Annex A를 조직, 인력, 물리, 기술 통제로 묶습니다. 아래 항목은 통제 주제를 가리킵니다.

| 통제 주제 | Rediacc 기능 |
|---------------|--------------------|
| 자산 목록 | 각 리포지터리에는 고유한 GUID가 있습니다. `rdc machine status <machine> --repositories`는 머신의 리포지터리를 나열합니다. |
| 암호화 | 모든 리포지터리는 자체 키로 저장 시 암호화됩니다. 원격 작업은 SSH로 실행됩니다. 구성 저장소는 클라이언트에서 암호화됩니다. |
| 접근 통제 | SSH 키, IP 바인딩과 팀 범위가 있는 API 토큰, 선택적 2단계 인증. |
| 백업 | 암호화된 대상으로의 `rdc repo push`와 `rdc repo pull`. `rdc repo admin validate`가 무결성을 검사합니다. [백업 대상](/ko/docs/backup-destinations)을 참고하세요. |
| 로깅과 모니터링 | 감사 로그는 인증, API 토큰, 구성 저장소, 라이선스, 머신 작업을 기록합니다. `rdc machine status`는 머신 상태를 보여 줍니다. |
| 네트워크 보안 | 리포지터리마다 Docker 데몬과 네트워크가 하나씩 있어서 리포지터리끼리 통신하지 않습니다. |
| 보안 개발 | 포크는 프로덕션과 동일한 테스트 환경을 제공합니다. 정제하지 않으면 포크에도 프로덕션 데이터가 그대로 있습니다. |

## 자산 관리

모든 리포지터리는 독립된 자산입니다.

- 생성할 때 GUID가 부여됩니다.
- `rdc machine status <machine> --repositories`는 머신별 리포지터리를 보여 줍니다.
- 포크 관계는 복제된 환경이 어디에서 왔는지 기록합니다.

## 변경 관리

포크 워크플로는 변경 프로세스에 잘 맞습니다.

1. **포크.** `rdc repo fork`가 프로덕션 리포지터리를 복사합니다.
2. **테스트.** 포크에 변경을 적용하고 검증합니다.
3. **승격.** `rdc repo promote`가 포크를 프로덕션으로 교체합니다.
4. **감사.** 감사 로그는 각 작업을 타임스탬프와 수행한 주체와 함께 기록합니다.

감사 로그는 무엇을 했는지 보여 줄 뿐 변경이 승인되었는지는 보여 주지 않습니다. 승인은 조직 자체의 프로세스에 남습니다.

## 모니터링

- 감사 로그 내보내기는 정기적인 보안 검토를 뒷받침합니다.
- `rdc machine status <machine> --system`은 머신 상태를 보여 줍니다.
- `rdc repo admin validate`는 예기치 않은 종료나 백업 후에 리포지터리 무결성을 검증합니다.

## 조직 보안 설정

소유자와 관리자는 포털의 조직 보안 페이지에서 조직 전체에 적용할 이 통제 항목을 설정합니다. 같은 페이지의 규정 준수 내보내기는 각 설정의 현재 값, 보안 레벨별 값, 아래 부속서 A 통제 항목을 함께 보여 주므로 감사인은 내보내기에서 표본을 골라 이 표와 대조할 수 있습니다. [조직 보안](/ko/docs/organization-security)을 참고하세요.

| 설정 | 내보내기 키 | 부속서 A 통제 항목 |
|---|---|---|
| 2단계 인증 필수 | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| 2단계 인증 유예 기간(일) | `identity.twoFactorGraceDays` | A.8.5 |
| 세션 유휴 시간 제한(분) | `session.idleMinutes` | A.8.5 |
| 세션 유지 시간(시간) | `session.absoluteHours` | A.8.5 |
| API 토큰 최대 기간(일) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API 토큰 만료 필수 | `token.apiExpiryRequired` | A.5.18 |
| 에이전트 권한 최대 기간(일) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| 연결된 AI는 원본 삭제를 요청할 수 없음 | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| 무인 실행 구간 최대 시간(시간) | `console.unattendedMaxHours` | A.8.2 |
| 필수 보안 메일 | `notice.mandatorySecurityMails` | A.8.15 |
| 초대 도메인 | `membership.inviteDomains` | A.5.16 |
| 저장소 유휴 잠금 최대 시간(분) | `config.maxIdleLockMinutes` | A.8.5 |
| 승인 창 최대 시간(분) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| 위험 허용 | `config.dangerousAllow` | A.8.2 |
| 키 변경 후 다시 초대 | `config.reinviteAfterKeyChange` | A.5.18 |
| 추가 인증 최소 수준 | `config.stepupMinimum` | A.5.17, A.8.5 |
| AI 모드 비활성화 | `console.aiModesDisabled` | A.8.2 |
| SSH 패스 유효 기간(일) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| 다른 조직의 저장소 인수 | `repository.takeover` | A.5.15, A.5.18 |
| 앱 복사본 시작 시 최대 공개 범위 | `exposure.copiesStart` | A.5.15 |
| 심각한 취약점이 있으면 모든 앱을 자동으로 닫기 | `exposure.autoClose` | A.8.16 |
| 앱의 최대 공개 상태(아직 제공되지 않음) | `exposure.appState` | A.5.15 |
| 잠금 해제에 패스키 필수 | `config.requirePasskey` | A.8.5 |
| 별도 승인 키 | `config.requireSeparateApprovalKey` | A.8.2 |
| 팀 격리 | `config.teamIsolation` | A.5.15 |
| 보안 담당자 | `notice.securityContact` | A.5.24 |

## 관련 문서

- [규정 준수 개요](/ko/docs/legal-overview)
- [아키텍처](/ko/docs/architecture)
- [리포지터리](/ko/docs/repositories)
