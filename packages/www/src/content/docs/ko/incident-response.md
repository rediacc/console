---
title: "인시던트 대응: 조사, 선언, 증거 보존"
description: "리포지터리나 머신에 대한 조사를 열고, 증거를 검증하고, 인시던트를 선언해 증거를 동결하고 24시간과 72시간 시계를 시작하고, rdc로 내보냅니다."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: ko
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# 인시던트 대응

이 워크플로는 고객 자신의 리포지터리 안에서 일어난 인시던트를 다룹니다. [포렌식](/ko/docs/forensics)에 설명된 기록을 읽습니다. Rediacc가 호스팅하는 계정에서는 이 기록이 계획 중이며 아직 사용할 수 없습니다. Rediacc 자체 시스템의 인시던트는 [보안 인시던트 대응](/ko/docs/security-incident-response)을 따릅니다.

## 접근

조사에는 유료 요금제와 소유자 또는 관리자 역할이 필요합니다. 조사를 열 때 최근 재인증을 요구하며 60분 동안 유효합니다. 모든 열람은 감사됩니다. Rediacc 지원 팀은 고객이 발급한 권한 부여가 있을 때만 데이터를 볼 수 있으며, 이 권한은 최대 7일 지속되고 언제든 폐기할 수 있습니다.

CLI 읽기에는 `forensics:read` 범위가 필요하고, 선언과 종료에는 `incident:manage`가 필요합니다. 소유자와 관리자는 포털에서 상승된 브라우저 승인을 거치면 둘 다 받습니다.

## 타임라인 읽기

포털의 **조사**는 먼저 앱 또는 서버와 시간을 묻습니다. 목록에는 기록을 보낸 적이 없는 항목이 표시됩니다. 앱 페이지와 서버 페이지에는 해당 타임라인으로 바로 이동하는 **조사** 버튼이 있습니다.

Investigate 페이지는 리포지터리나 머신 하나를 최대 31일 기간의 감사 이벤트, 실행, 네트워크 플로, 파일 열기, 이상 징후 타임라인으로 병합합니다. 증거가 없는 구간은 머신과 이유를 적은 공백 행으로 나타납니다. 같은 데이터를 CLI에서도 얻을 수 있습니다.

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since`와 `--until`은 ISO 8601 시각이나 `90m`, `24h`, `7d`처럼 지금부터 거슬러 올라가는 기간을 받습니다. 기본 기간은 최근 24시간입니다.

## 증거 검증

**증거 검증**은 브라우저에서 해당 기간의 해시 체인을 다시 계산하고 모든 공백과 편집을 나열합니다. 2GiB가 넘는 증거는 브라우저에서 처리하기에 너무 크므로 디렉터리에서 검증하세요.

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

공백이나 편집을 찾으면 명령은 `1`로 종료됩니다. `--machine-key`는 디렉터리 밖에서 가져온 64자 머신 키를 제공하며 반복할 수 있습니다.

## 인시던트 선언

선언하면 증거가 동결됩니다. 인시던트가 기간, 선언자, 인지 시각과 함께 기록되고, 기간은 삭제로부터 보호되며, 리포지터리가 `incident-<id>` 태그의 스냅샷으로 포크되고, 캡처가 `full`로 전환됩니다.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

세 개의 시계는 인지 시점에 시작하며, 이 시점은 선언보다 앞서 설정할 수 있지만 늦출 수는 없습니다.

| 시계 | 기한 |
|---|---|
| 조기 경보 | 인지 후 24시간 |
| 통지 | 인지 후 72시간 |
| 최종 보고서 | 통지 후 달력상 1개월 |

`rdc incident status [id]`는 각 시계를 대기 중, 6시간 이내 마감, 기한 초과, 완료로 보여 줍니다.

머신 단계가 실패하면 기록은 유지되고, `1`로 종료하며, 실패한 단계만 반복하는 명령을 알려 줍니다.

```bash
rdc incident declare mail --resume <id>
```

`--resume`은 원래의 기간과 인지 시점을 유지하므로 `--since`, `--until`, `--aware-at`과는 함께 쓸 수 없습니다.

## 증거 내보내기

```bash
rdc incident export <id> --out ./incident-evidence
```

내보내기에는 인시던트 기록, 타임라인, 원시 증거 파일이 들어 있습니다. 체인은 그 과정에서 검증되며 결과는 `verification.json`에 있습니다. 증거에 공백이나 편집이 있으면 명령은 `1`로 종료됩니다. `--stage`를 주면 대신 서명된 보고서를 작성합니다([인시던트 보고서](/ko/docs/incident-reports)).

## 인시던트 종료

```bash
rdc incident close <id>
```

증거에 대한 보호는 종료 후 30일에 끝납니다.

## 관련 문서

- [포렌식](/ko/docs/forensics)
- [인시던트 보고서](/ko/docs/incident-reports)
- [보안 인시던트 대응](/ko/docs/security-incident-response)
