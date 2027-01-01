---
title: "규정 준수가 실제로 요구하는 것"
description: "Rediacc의 셀프 호스팅 아키텍처가 주요 규정 준수 프레임워크와 어떻게 대응하는지, 그리고 책임이 고객에게 남는 부분."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: ko
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Rediacc는 고객 자신의 머신에서 실행됩니다. 리포지터리 데이터는 포크와 배포 중에도 그 머신에 머물며, 고객은 그 데이터의 컨트롤러이자 처리자입니다. 고객이 [호스팅 명령 서비스](/ko/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)와 AI 채팅을 사용할 때 이들이 읽는 내용에 대해서는 Rediacc가 처리자입니다. 호스팅 백업은 암호화되어 저장되며 키는 고객이 보유합니다. 이 섹션의 페이지들은 Rediacc의 기술적 기능을 공식 원문 링크와 함께 개별 규정에 대응시킵니다.

이 페이지들은 아키텍처가 어떻게 요구 사항을 뒷받침하는지 설명할 뿐이며, 법률 자문이나 인증이 아닙니다. 정책, 절차, 교육, 제3자 감사는 계속 고객의 몫입니다.

## 프레임워크

| 프레임워크 | 범위 | 페이지 |
|-----------|-------|------|
| GDPR | EU 개인정보 보호 | [GDPR](/ko/docs/legal-gdpr) |
| SOC 2 | 신뢰 서비스 기준 | [SOC 2](/ko/docs/legal-soc2) |
| HIPAA | 미국 건강 정보 | [HIPAA](/ko/docs/legal-hipaa) |
| CCPA | 캘리포니아 개인정보 권리 | [CCPA](/ko/docs/legal-ccpa) |
| ISO 27001 | 정보 보안 통제 | [ISO 27001](/ko/docs/legal-iso27001) |
| PCI DSS | 결제 카드 데이터 | [PCI DSS](/ko/docs/legal-pci-dss) |
| NIS2와 DORA | EU 사이버 보안과 금융 복원력 | [NIS2와 DORA](/ko/docs/legal-nis2-dora) |
| 데이터 거주 법률 | PIPL, LGPD, KVKK, PIPA 등 | [데이터 주권](/ko/docs/legal-data-sovereignty) |

## 공통 기반

모든 프레임워크 페이지는 같은 기능으로 돌아옵니다.

- **저장 시 암호화.** 모든 리포지터리는 자체 키로 저장 시 암호화됩니다. 리포지터리 자격 증명은 고객의 구성에 보관됩니다.
- **격리.** 각 리포지터리는 자체 네트워크를 가진 자체 Docker 데몬에서 실행되므로, 서로 다른 리포지터리의 컨테이너는 통신하지 않습니다.
- **로컬 포크.** `rdc repo fork`는 네트워크 전송 없이 같은 머신에 몇 초 만에 사본을 만듭니다.
- **암호화된 백업.** `rdc repo push`와 `rdc repo pull`은 암호화된 볼륨을 SSH로 옮깁니다. [백업 대상](/ko/docs/backup-destinations)을 참고하세요.
- **감사 로그.** 인증, API 토큰, 구성 저장소 작업, 라이선스, CLI 머신 작업이 기록됩니다. 조직 관리자는 포털 활동 페이지에서 이를 읽고, 내보내기는 요청 시 지원팀을 통해 제공됩니다.
- **선택적 구성 저장소.** 구성은 업로드 전에 클라이언트에서 암호화되며 서버에는 암호문만 있습니다. [구성 스토리지](/ko/docs/config-storage)를 참고하세요.
- **인시던트 증거.** 유료 요금제는 인시던트 시계를 더합니다. 리포지터리별 네트워크 플로 기록은 계획 중이며 Rediacc가 호스팅하는 계정에서는 아직 사용할 수 없습니다. [인시던트 대응](/ko/docs/incident-response)을 참고하세요.

## 다루지 않는 것

계정 서비스(포털, 라이선스, 감사 로그, 구성 저장소)는 Rediacc가 미국 기업인 Cloudflare에서 운영하며 구성원 이메일과 감사 이벤트 같은 계정 데이터를 처리합니다. 선택한 리전이 그 데이터가 있는 위치를 정합니다. [데이터 리전](/ko/docs/data-regions)을 참고하세요.

## 약관 동의

**/account/terms**의 서비스 약관 페이지는 구성원이 현재 서비스 약관에 동의했음을 기록합니다. 새 버전이 시행될 때 나타납니다. 이미 동의한 계정에는 동의한 버전과 **계속** 컨트롤이 표시됩니다.

- **동의하고 계속**은 현재 버전에 대한 동의를 저장하고 요청했던 페이지로 돌아갑니다.
- **검토**는 공개된 서비스 약관과 개인정보 처리방침을 엽니다. 업데이트 안내와 계정 설정의 Legal 카드에서 열 수 있습니다. 이 카드에는 게시된 모든 버전과 구성원이 동의한 날짜도 나열됩니다.

## 관련 문서

- [아키텍처](/ko/docs/architecture)
- [리포지터리](/ko/docs/repositories)
- [계정 보안](/ko/docs/account-security)
