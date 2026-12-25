---
title: "모니터링"
description: "머신 상태, 리포지터리 상태, 컨테이너, 서비스, 스토리지를 점검하고 CLI에서 진단을 실행합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: ko
sourceHash: "3f198cf606092ff9"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 모니터링

CLI는 머신, 리포지터리, 컨테이너, 서비스, 로컬 환경의 상태를 보고합니다. 모든 점검은 읽기 전용이며 종료 코드를 돌려주므로, 같은 명령이 직접 실행할 때와 CI에서 모두 동작합니다.

## 머신 상태

```bash
rdc machine health server-1
```

보고서는 시스템 리소스, 컨테이너, systemd 서비스, 디스크 상태, 리포지터리 마운트와 사용량, 백업, 라이선스, 오래된 Rediacc 에이전트 프로세스, 리포지터리 상태, 프록시 인증서를 다룹니다. 각 발견 사항에는 코드, 심각도(`info`, `warning`, `error`, `critical`), 대상, 세부 정보가 있습니다. 안전한 수정이 있는 발견 사항에는 `fix`도 있습니다.

| 종료 코드 | 의미 |
|---|---|
| `0` | 발견 사항 없음 |
| `1` | 경고 |
| `2` | 오류 |
| `3` | 치명적: 고장 나는 디스크, 또는 재시작 루프에 빠진 컨테이너나 서비스 |

`findings`와 리포지터리마다 `repo_health` 항목 하나를 포함한 전체 보고서는 `--output json`을 추가하세요.

만료까지 21일 미만인 인증서는 `cert.expiry.near`(경고, 7일 미만이면 오류)를 일으킵니다. 프록시는 30일 전에 갱신하므로 알림이 있다면 갱신이 며칠째 실패하고 있다는 뜻입니다. `acme.challenge.cname-shared`는 갱신이 충돌하게 만드는 DNS 레코드를 표시합니다. 둘 다 [복구](/en/docs/monitoring-repair)로 해결됩니다.

## 리포지터리 상태

Rediaccfile은 `health()` 함수를 정의할 수 있습니다. 종료 `0`은 정상, `1`은 경고, `2`는 오류입니다([서비스](/en/docs/services)).

```bash
rdc repo health my-app@server-1
```

`health()` 점검이 없는 리포지터리는 **no check**를 출력하고 `0`으로 종료하며, 정상으로 보고되지는 않습니다. 제한 시간을 넘기거나, 강제 종료되거나, 머신에 닿을 수 없는 점검은 오류입니다. `rdc machine health`는 마운트된 모든 리포지터리의 점검을 실행하고 가장 나쁜 수준을 자신의 종료 코드에 반영합니다.

## 컨테이너, 서비스, 리포지터리

`rdc machine status`는 보기마다 플래그 하나를 받습니다. 각 보기는 `--output json`을 받습니다.

| 명령 | 표시 내용 |
|---|---|
| `rdc machine status server-1` | 호스트, 메모리, 디스크, 데이터스토어, 리포지터리별 개요 |
| `rdc machine status server-1 --containers` | 컨테이너 상태, 건강, CPU, 메모리, 소유 리포지터리 |
| `rdc machine status server-1 --services` | systemd 유닛, 상태, 재시작 횟수 |
| `rdc machine status server-1 --repositories` | 크기, 마운트 상태, Docker 데몬, 컨테이너, 디스크 사용량 |

`--health-check`는 능동적인 컨테이너 점검을 더합니다. `--stability-check`는 실패한 유닛과 재시작이 3번을 넘은 유닛을 표시합니다. `--search <text>`는 이름이나 마운트 경로로 리포지터리를 필터링합니다.

## 스토리지 상태

`rdc machine status server-1 --storage-health`는 리포지터리별 할당량, 할당, 고유 및 공유 데이터, 회수 가능한 공간과 풀 요약을 보고합니다. [스토리지 상태와 스크럽](/en/docs/monitoring-storage)을 참고하세요.

## 복구

`rdc machine repair`는 상태 발견 사항에 대한 안전한 수정을 적용하고 다시 점검합니다. 등급, 유지 관리 시간대, 리포지터리 복구, ACME 앵커는 [복구](/en/docs/monitoring-repair)에 있습니다.

## 진단

```bash
rdc doctor
```

`rdc doctor`는 CLI, Node.js, Rediacc 에이전트, Docker, 활성 구성, SSH 키, 로컬 가상 머신 지원을 점검합니다. 각 점검은 OK, Warning, Error로 보고되며 종료 코드는 그에 따라 `0`, `1`, `2`입니다. 무엇이든 실패하면 가장 먼저 실행하세요.

## 배포 중 서비스 준비 상태

`repo up` 중에 Docker가 정상으로 보고한 서비스는 즉시 신뢰합니다. 그 밖의 HTTP 서비스는 최대 15초 동안 TCP로 탐색합니다. 시작이 느린 서비스의 [Docker 상태 점검](https://docs.docker.com/reference/dockerfile/#healthcheck)은 배포에 분명한 준비 신호를 줍니다.

## 관련 문서

- [모니터링: 복구](/en/docs/monitoring-repair)
- [모니터링: 스토리지 상태와 스크럽](/en/docs/monitoring-storage)
- [문제 해결](/en/docs/troubleshooting)
- [서비스](/en/docs/services)
- [SIEM 연동](/en/docs/siem-integration)
