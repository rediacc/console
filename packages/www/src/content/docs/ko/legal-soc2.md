---
title: "SOC 2 준수"
description: "Rediacc의 감사 로그, 변경 워크플로, 접근 통제가 SOC 2 신뢰 서비스 기준의 증거를 어떻게 뒷받침하는지."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: ko
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2는 AICPA의 인증(attestation) 프레임워크입니다. 감사인은 조직의 통제가 다섯 가지 신뢰 서비스 기준(보안, 가용성, 처리 무결성, 기밀성, 개인정보 보호)에 비추어 작동하는지 시험합니다. 참고: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc는 셀프 호스팅 도구에 대한 SOC 2 보고서를 보유하고 있지 않으며, 조직을 규정 준수 상태로 만들어 줄 수 없습니다. 감사인이 표본으로 확인할 수 있는 기술적 통제와 증거를 제공합니다.

## 기준 매핑

| 기준 | Rediacc 기능 |
|----------|--------------------|
| 보안(CC6) | 리포지터리별 저장 시 암호화, 머신에 대한 SSH 키 접근, 리포지터리마다 Docker 데몬과 네트워크 하나. 자격 증명은 고객의 구성에 보관됩니다. |
| 가용성(A1) | `rdc repo push`와 `rdc repo pull`을 통한 암호화된 백업, 롤백용 포크. [백업 대상](/ko/docs/backup-destinations)을 참고하세요. |
| 처리 무결성(PI1) | Rediaccfile의 `up`과 `down` 훅으로 배포를 반복 가능하게 합니다. `rdc repo admin validate`가 리포지터리 무결성을 검사합니다. |
| 기밀성(C1) | 리포지터리별 암호화와 격리. 구성 저장소는 클라이언트에서 암호화되며 서버는 암호문만 보관합니다. |
| 개인정보 보호(P1-P8) | 리포지터리 데이터는 고객의 머신에 남습니다. 단, 암호화되는 호스팅 백업과 [호스팅 명령 서비스](/ko/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) 및 AI 채팅이 읽는 내용은 예외입니다. 암호화 자격 증명은 고객의 구성에 보관됩니다. |

## 감사 추적

감사 로그는 다음을 기록합니다.

- **인증.** 로그인, 로그아웃, 암호 변경, 2단계 인증 변경, 세션 폐기.
- **권한 부여.** API 토큰 생성과 폐기, 역할 변경, 팀 구성원.
- **구성.** 구성 저장소 푸시와 풀, 구성원 관리, 접근 실패.
- **라이선스.** 라이선스 발급과 구독 변경.
- **머신 작업.** 리포지터리 생성, 시작, 중지, 삭제, 포크, 백업 푸시와 풀, 파일 동기화, 터미널 세션.

조직 관리자는 포털 활동 페이지에서 유형과 날짜로 필터링하고 자체 도구용으로 JSON을 내보낼 수 있습니다. [계정 보안](/ko/docs/account-security)을 참고하세요.

## 변경 관리

포크는 프로덕션 상태에서 출발하는 검토 가능한 변경 경로를 제공합니다.

1. `rdc repo fork`로 프로덕션 리포지터리를 포크합니다.
2. 포크에 변경을 적용하고 테스트합니다.
3. `rdc repo promote`로 포크를 승격합니다.

머신 작업은 타임스탬프와 수행한 주체와 함께 감사 로그에 기록됩니다. 로그는 무엇을 했는지만 보여 줄 뿐 승인되었는지는 보여 주지 않으므로, 승인과 검토 단계는 조직 자체의 프로세스입니다.

## 접근 통제

- **머신.** SSH 키 인증.
- **API 토큰.** 범위가 지정된 권한과 선택적 IP 바인딩. 구성원이 팀을 떠나면 토큰이 폐기됩니다.
- **리포지터리.** 리포지터리 하나에 대한 접근이 같은 머신의 다른 리포지터리에 대한 접근을 부여하지 않습니다.
- **구성 저장소.** 순환하는 토큰과 즉각적인 구성원 접근 폐기. [구성 스토리지](/ko/docs/config-storage)를 참고하세요.

## 조직 보안 설정

소유자와 관리자는 포털의 조직 보안 페이지에서 조직 전체에 적용할 이 통제 항목을 설정합니다. 같은 페이지의 규정 준수 내보내기는 각 설정의 현재 값, 보안 레벨별 값, 아래 기준을 함께 보여 주므로 감사인은 내보내기에서 표본을 골라 이 표와 대조할 수 있습니다. [조직 보안](/ko/docs/organization-security)을 참고하세요.

| 설정 | 내보내기 키 | SOC 2 기준 |
|---|---|---|
| 2단계 인증 필수 | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| 2단계 인증 유예 기간(일) | `identity.twoFactorGraceDays` | CC6.1 |
| 세션 유휴 시간 제한(분) | `session.idleMinutes` | CC6.1 |
| 세션 유지 시간(시간) | `session.absoluteHours` | CC6.1 |
| API 토큰 최대 기간(일) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API 토큰 만료 필수 | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| 에이전트 권한 최대 기간(일) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| 연결된 AI는 원본 삭제를 요청할 수 없음 | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| 무인 실행 구간 최대 시간(시간) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| 필수 보안 메일 | `notice.mandatorySecurityMails` | CC7.2 |
| 초대 도메인 | `membership.inviteDomains` | CC6.2 |
| 저장소 유휴 잠금 최대 시간(분) | `config.maxIdleLockMinutes` | CC6.1 |
| 승인 창 최대 시간(분) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| 위험 허용 | `config.dangerousAllow` | CC6.3, CC8.1 |
| 키 변경 후 다시 초대 | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| 추가 인증 최소 수준 | `config.stepupMinimum` | CC6.1 |
| AI 모드 비활성화 | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH 패스 유효 기간(일) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| 다른 조직의 저장소 인수 | `repository.takeover` | CC6.2, CC6.3 |
| 앱 복사본 시작 시 최대 공개 범위 | `exposure.copiesStart` | CC6.1, CC6.6 |
| 심각한 취약점이 있으면 모든 앱을 자동으로 닫기 | `exposure.autoClose` | CC6.6, CC7.3 |
| 앱의 최대 공개 상태(아직 제공되지 않음) | `exposure.appState` | CC6.6 |
| 잠금 해제에 패스키 필수 | `config.requirePasskey` | CC6.1 |
| 별도 승인 키 | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| 팀 격리 | `config.teamIsolation` | CC6.1, CC6.3 |
| 보안 담당자 | `notice.securityContact` | CC7.3 |

## 관련 문서

- [규정 준수 개요](/ko/docs/legal-overview)
- [보안 모델](/ko/docs/security-model)
- [리포지터리](/ko/docs/repositories)
