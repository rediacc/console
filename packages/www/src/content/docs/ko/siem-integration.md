---
title: SIEM 연동
description: Rediacc 감사 이벤트를 Splunk, OpenSearch, Sentinel 또는 OpenTelemetry 호환 SIEM으로 보내고, 같은 이벤트를 포털에서 읽습니다.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: ko
sourceHash: "1c4f84349bd88ca4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM 연동

모든 계정 수준 이벤트(로그인, 구성 스토리지, 라이선스)와 모든 머신 수준 CLI 작업(`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`)은 계정 서버의 감사 로그에 저장되며 OpenTelemetry 로그 레코드로도 내보내집니다. 계정 서버를 가리키는 OpenTelemetry Collector가 이 레코드를 Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch 또는 다른 SIEM으로 전달합니다.

Collector 참조 배포는 공개 리포지토리의 [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector)에 있습니다.

## 레코드 속성

이벤트 유형은 닫힌 목록이며 추가하려면 CI가 관문으로 검사하는 코드 변경이 필요하므로, 규칙 작성자는 이 어휘를 믿고 쓸 수 있습니다.

| 속성 | 의미 |
|---|---|
| `event.domain` | 항상 `rediacc.audit`. 다른 로그를 무시하려면 이것으로 필터링 |
| `event.name` | `cli.repo.up` 같은 이벤트 유형 |
| `event.source` | `cli`, `api`, `system` 등 |
| `enduser.id` | 작업을 시작한 사용자 |
| `organization.id`, `team.id` | 조직과 팀 범위 |
| `audit.data.*` | 평탄화된 작업 세부 정보 |

## 파이프라인 설정

1. Collector를 배포합니다.

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   `:4318`(HTTP 위의 OTLP)에서 수신하며 기본적으로 레코드를 자체 출력에 인쇄하므로, 먼저 파이프라인을 확인하는 데 유용합니다.

2. 환경 변수로 계정 서버가 이를 가리키게 한 뒤 서버를 재시작합니다. 온프레미스 서버는 프로세스 환경에 설정합니다.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. `config.yaml`에서 익스포터 하나의 주석을 풀고 `logs` 파이프라인의 `debug` 대신 사용한 뒤 Collector를 재시작합니다. 이 파일에는 OpenSearch, Splunk HEC, AWS CloudWatch Logs, Microsoft Sentinel(Azure Monitor 익스포터 경유)의 예시가 있습니다. 로그를 받는 어떤 [contrib 익스포터](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter)든 동작합니다.

암호, 토큰, 시크릿 같은 민감한 키는 내보내기 전에 Collector에서 마스킹됩니다.

## 탐지 규칙

이벤트는 [Sigma](https://sigmahq.io) 규칙에 알맞으며, `sigma-cli`가 이를 SIEM별 네이티브 쿼리로 변환합니다. 이 규칙은 실패한 리포지토리 포크와 일치합니다.

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## 안정성

내보내기는 보내고 잊는 방식입니다. Collector 장애가 Rediacc 요청을 막거나 실패시키는 일은 없으며, 모든 이벤트는 여전히 감사 로그에 보관됩니다. Collector의 배치와 재시도가 짧은 장애를 흡수합니다.

## 규정 준수

감사 파이프라인은 GDPR 제30조, SOC 2 CC6.1과 CC7.2, PCI DSS Req 10, NIS2 제21조 같은 접근 로깅 및 모니터링 통제의 입력입니다. 인시던트 타임라인, 시계, 단계별 보고서는 별도의 기능입니다([인시던트 대응](/en/docs/incident-response)).

## 콘솔 감사

**/account/console/audit**은 소유자와 관리자를 위한, 웹 콘솔을 통해 수행한 작업의 포털 내 보기입니다. 누가 무엇을 실행했는지 답해 주며, SIEM을 연결하기 전에 가장 빨리 확인하는 방법입니다.

1. 기록을 읽습니다. 명령 실행, 구성과 정책 저장, 단계 상승과 reveal이 최신순으로 시각, 유형, 행위자, 대상, 세부 정보와 함께 표시됩니다. 에이전트와 지원 행위자는 표시됩니다.
2. 이벤트 유형이나 행위자 사용자 ID로 필터링하고, **Load more**를 선택해 더 오래된 기록을 봅니다.
3. 해시 체인을 확인합니다. 각 날짜는 온전함, 깨짐, 아직 압축되지 않음 중 하나로 표시되며, 읽을 수 없는 기록은 개수가 표시됩니다.

감사가 없는 요금제의 조직은 일별 기록 수 미리 보기와 구독 페이지 링크를 봅니다.

## 관련 문서

- [모니터링](/en/docs/monitoring)
- [포렌식](/en/docs/forensics)
- [보안 모델](/en/docs/security-model)
