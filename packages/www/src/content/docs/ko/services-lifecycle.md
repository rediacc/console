---
title: "Rediaccfile 수명 주기"
description: "Rediaccfile 함수의 상태 점검, 복구 등급, 제한 시간, 종료 순서."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: ko
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rediaccfile 수명 주기

`up()`과 `down()` 외에도 Rediaccfile은 리포지토리의 상태를 보고하고 복구할 수 있습니다. 각 함수에는 시간 제한이 있으며, `down()`은 컨테이너가 멈추기 전에 항상 끝낼 기회를 얻습니다. 기본은 [서비스](/en/docs/services)에 있습니다.

## 상태

`health()`는 종료 코드로 리포지토리 자체의 상태를 보고합니다. `0`은 정상, `1`은 경고, `2`는 오류, `75`는 아직 워밍업 중(경고)입니다. `rdc repo health`, `rdc machine health`, 배포 상태 관문에서 실행됩니다.

- 모든 Rediaccfile의 `health()`가 실행되며 가장 나쁜 수준이 반영됩니다.
- 어떤 Rediaccfile도 `health()`를 정의하지 않은 리포지토리는 정상이 아니라 점검 없음으로 보고합니다.
- 제한 시간 초과는 `rdc repo health`와 `rdc machine health`에서는 오류입니다. 배포 상태 관문은 이를 아직 워밍업 중으로 읽고 다시 시도합니다.

## 복구

`repair()`는 `rdc repo repair`에서 실행되며, `health()`가 정상이 아닌 리포지토리에 대해서는 `rdc machine repair`에서도 실행됩니다. 자기 파일의 `health()`가 정상이 아닐 때만 실행되며, 이후에 `health()`가 다시 실행됩니다. 실패하거나 제한 시간을 넘긴 `repair()`는 오류입니다. 아직 워밍업 중인 리포지토리는 그대로 두어야 합니다.

`repair()`는 `REDIACC_HEALTH_LEVEL`(`warning` 또는 `error`)과 `REDIACC_HEALTH_OUTPUT`(`health()` 출력의 끝부분)을 받습니다. 주석 줄로 함수의 안전 정도를 선언합니다.

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| 등급 | 실행 주체 |
|---|---|
| `auto-safe` | `rdc machine repair`와 `rdc repo repair`가 스스로 실행 |
| `auto-with-backup` | `--with-backup`을 줄 때만, 스냅샷이 성공한 뒤에 실행 |
| `operator-only` | 스스로는 절대 실행하지 않음. `rdc repo repair`는 먼저 묻거나 `--yes`를 받고, `rdc machine repair`는 절대 실행하지 않음 |

선언이 없는 `repair()`는 `operator-only`입니다. `window=only`는 `--window-override`를 주지 않는 한 실행을 머신의 유지 관리 시간대([모니터링](/en/docs/monitoring#repair) 참고)로 제한합니다. 여러 줄이 등급을 선언하면 가장 제한적인 것이 반영됩니다.

## 제한 시간

`up()`과 `down()`은 각각 10분입니다. `--up-timeout`과 `--down-timeout`으로, 또는 머신의 `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT`, `RENET_REPAIR_TIMEOUT`으로 바꿀 수 있습니다. Rediaccfile은 주석 줄로 제한을 올릴 수 있습니다.

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| 키 | 기본값 | 상한 |
|---|---|---|
| `up` | 10분 | 60분 |
| `down` | 10분 | 15분 |
| `backup` | 30초 | 300초 |
| `health` | 30초 | 300초 |
| `repair` | 5분 | 30분 |

지시문은 제한을 올리기만 하고 상한으로 잘리므로, 리포지토리가 `down()`을 강제 종료 수준으로 줄일 수는 없습니다. 알 수 없는 키는 경고와 함께 무시됩니다. 제한 시간을 넘기면 함수에 멈추라고 요청하고 10초 뒤에 강제 종료합니다.

## 종료 순서

리포지토리의 컨테이너는 `down()`이 끝나기 전까지 멈추지 않습니다. `rdc repo down --unmount`, `machine converge`, 리포지토리의 Docker 서비스 재시작, 호스트 종료가 모두 해당하며, `down()`은 멈출 때마다 한 번 실행됩니다.

- `repo down --unmount`처럼 `down()`이 먼저 필요한 경로에서 `down()`이 제한 시간을 넘기면 컨테이너는 계속 실행됩니다. `--force`는 그래도 계속 진행합니다.
- 호스트 종료나 서비스 재시작 중에 `down()`이 제한 시간을 넘기면 강제 종료되고 중지는 계속됩니다.
- Docker 데몬이나 호스트의 크래시, 정전이 일어나면 `down()`은 건너뜁니다.

## 관련 문서

- [서비스](/en/docs/services)
- [자동 시작 및 복구](/en/docs/autostart-recovery)
- [모니터링](/en/docs/monitoring)
