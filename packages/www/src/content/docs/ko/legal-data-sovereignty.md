---
title: "데이터 주권"
description: "Rediacc의 셀프 호스팅 아키텍처가 전 세계 관할권의 데이터 거주 및 주권 요구 사항을 어떻게 뒷받침하는지."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: ko
sourceHash: "3326dac0ddf1fdf6"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

많은 나라가 개인정보를 국경 안에서 저장하고 처리하도록 요구하거나 해외 이전을 제한합니다. Rediacc의 리포지터리 데이터는 고객이 선택한 머신에 머물므로, 그 머신을 요구되는 관할권에 두면 데이터도 그곳에 남습니다. 포크는 같은 머신에서 만들어지며, 백업은 Rediacc의 호스팅 저장소 또는 고객이 구성한 대상으로 갑니다.

이 페이지는 관련 법률을 나열합니다. 특정 배포가 법률을 충족하는지는 머신과 백업 대상이 어디에 있느냐에 달려 있으며, 이는 고객이 정합니다.

## 셀프 호스팅이 바꾸는 것

| 속성 | 호스팅 SaaS | 셀프 호스팅 Rediacc |
|----------|-------------|---------------------|
| 리포지터리 데이터 위치 | 공급자의 데이터센터 | 고객의 머신 |
| 리포지터리 데이터의 국경 간 이전 | 공급자에 따라 다름 | 실행 중인 데이터는 없음. 단, [호스팅 명령 서비스](/ko/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)와 AI 채팅이 읽는 내용은 예외. Rediacc AI를 사용하면 채팅은 Anthropic으로 전달되며, Anthropic은 미국, 유럽, 아시아 및 호주에서 이를 처리할 수 있고 데이터는 미국에 저장합니다. 백업은 계정 리전 또는 고객이 고른 대상으로 감 |
| 암호화 자격 증명 | 흔히 공급자가 관리 | 고객의 구성에 보관 |
| 스테이징 복사본 | 고객의 통제를 벗어날 수 있음 | 같은 머신의 포크 |

## 로컬이 아닌 것

Rediacc 계정 서비스(포털, 라이선스, 감사 로그, 선택적 구성 저장소)는 가입할 때 선택한 리전에서 Rediacc가 호스팅합니다. 이곳에는 계정 데이터와 암호화된 구성 블롭이 있고, Rediacc가 호스팅하는 백업 스토리지를 쓰면 암호화된 백업도 있습니다. 그 안의 리포지터리 데이터는 읽을 수 없습니다. [호스팅 명령 서비스](/ko/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)와 AI 채팅은 다릅니다. 이들은 작동하는 동안 명령, 그 출력, 그리고 읽는 내용을 읽을 수 있는 형태로 처리합니다. 각 데이터 유형이 있는 위치와 어떤 배치가 보장되고 어떤 것이 최선 노력인지는 [데이터 리전](/ko/docs/data-regions)을 참고하세요.

고객이 자체 서버에서 운영하지 않는 한 이 서비스는 미국 기업인 Cloudflare에서 실행됩니다. EU 리전에서는 구성, 호스팅 백업, 감사 파일이 EU에 저장됩니다. 구성과 백업은 고객이 보유한 키로 암호화되며, 계정 데이터는 Cloudflare에서 읽을 수 있습니다. 계정이 있는 모든 플랜에서는 대신 계정 서비스를 자체 서버에서 운영할 수 있습니다. [온프레미스 설치](/ko/docs/on-premise)를 참고하세요. 이런 서버에는 Rediacc가 서명한 인증서가 필요합니다. 인증서가 만료되면 머신은 이 서버가 새로 발급하거나 갱신한 라이선스를 받아들이지 않습니다. 리포지터리의 복사와 이동도 갱신할 때까지 기다립니다. 실행 중인 애플리케이션은 계속 동작합니다.

## 관할권

각 항목은 법률과 셀프 호스팅이 다루는 규칙의 종류를 적습니다. 의존하기 전에 최신 원문을 확인하세요.

| 관할권 | 법률 | 관련 규칙 |
|--------------|-----|---------------|
| 유럽 연합 | [GDPR](https://gdpr-info.eu/) | EU/EEA 밖으로의 이전에는 이전 수단이 필요합니다. [GDPR 준수](/ko/docs/legal-gdpr)를 참고하세요. |
| 중국 | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | 국경 간 이전에는 보안 평가가 필요할 수 있습니다. |
| 브라질 | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | 보안 조치와 제한되는 국제 이전. |
| 인도 | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | 정부는 지정한 국가로의 이전을 제한할 수 있습니다. |
| 튀르키예 | [KVKK](https://kvkk.gov.tr/en/) | 국제 이전이 제한됩니다. |
| 대한민국 | [PIPA](https://www.pipc.go.kr/eng/index.do) | 저장과 전송 중 개인정보 암호화. |
| 일본 | [APPI](https://www.ppc.go.jp/en/legal/) | 이전에는 수령자에게서 적절한 보호가 필요합니다. |
| 호주 | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | 해외 공개에 대한 APP 8과 보안에 대한 APP 11. |
| 아랍에미리트 | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | 보안 조치와 제한되는 이전. |
| 사우디아라비아 | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | 이전 제한과 현지화 기대. |
| 싱가포르 | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | 합리적인 보안과 이전 한도. |
| 러시아 | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | 러시아 시민의 개인정보는 러시아 내 서버에 저장. |

암호화나 보안 조치를 요구하는 법률에 대해, 리포지터리별 저장 시 암호화와 리포지터리별 격리가 Rediacc가 제공하는 기술적 조치입니다.

## 데이터를 관할권 안에 두기

1. 머신을 요구되는 국가나 리전에서 실행합니다.
2. 백업 대상을 같은 관할권의 스토리지로 지정합니다. [백업 대상](/ko/docs/backup-destinations)을 참고하세요.
3. 법적 요구에 맞는 계정 리전을 고릅니다. 선택은 바꿀 수 없습니다.

## 관련 문서

- [규정 준수 개요](/ko/docs/legal-overview)
- [데이터 리전](/ko/docs/data-regions)
- [GDPR 준수](/ko/docs/legal-gdpr)
