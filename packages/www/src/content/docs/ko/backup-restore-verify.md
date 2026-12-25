---
title: "백업 검증과 복구"
description: "스냅샷이 복원되는지 확인하고, 디스크 키를 증명하고, 손상된 청크를 복구하고, 남은 것을 건져 내고, 실패 알림을 읽습니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: ko
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 백업 검증과 복구

업로드된 스냅샷이 곧 복원되는 스냅샷은 아닙니다. 각 스냅샷에는 검증 상태가 있으며, 아래의 점검이 그 상태를 옮깁니다.

| 상태 | 설정 주체 | 증명하는 것 |
|-------|--------|--------|
| `unverified` | 모든 새 스냅샷 | 아직 아무것도 |
| `verified` | 실행 뒤의 표본 점검, `--deep`, 또는 문제 없는 `--store` 통과 | 앵커나 저장된 청크가 해시와 일치함 |
| `proven` | `rdc backup check` 또는 `--restore-test` | 디스크 키로 실제 내용이 열림 |
| `failed` | 문제를 찾은 모든 점검 | 신뢰해서는 안 됨 |

`failed` 스냅샷은 같은 데이터를 읽은 점검이 통과할 때까지 실패로 남습니다. 보존 정책도 각 스트림의 가장 최근 `verified`와 가장 최근 `proven` 스냅샷을 유지하며, 둘 중 하나를 삭제하는 것은 거부됩니다.

## 점검 실행

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep`은 머신에서 모든 셀을 다시 해시합니다.
- `--store`는 서버가 저장된 모든 청크를 다시 해시하고 없거나 손상된 청크를 알려 줍니다. 청크를 공유하므로 해당 리포지터리와 그 포크, 다른 머신에 있는 사본까지 검사합니다.
- `--restore-test`는 앵커의 스냅샷을 저장소에서 임시 이름으로 복원하고, 비교한 뒤, 사본을 삭제합니다. 원본에 여유 공간이 없으면 `--restore-to <machine>`으로 다른 곳에서 실행합니다.
- `rdc backup check`는 해당 머신에서 만든 이 리포지터리의 가장 최근 스냅샷을 가져와, 그 목록을 디스크 키로 열고 파일 하나를 임시 디렉터리에 복원합니다. 포크는 `name:tag`로 검사합니다. `--path <file>`로 파일을 고릅니다. 저장된 목록이 없는 스냅샷은 `proven`이 되지 않습니다.

처음 세 가지는 함께 쓸 수 없습니다. 예약된 유닛에는 디스크 키가 없으므로 `check`와 `--restore-test`는 CLI에서 실행합니다. `check`는 매월, `--restore-test`는 분기마다가 적당한 주기입니다.

## 예약된 검증

`rdc backup schedule`은 매 실행 뒤에 무작위 셀의 표본 점검을 추가하고, 실행마다 리포지터리 하나를 전부 검증하며 모든 리포지터리를 돌아가는 일일 타이머를 추가합니다. 전략의 `verify` 블록이 이를 조정합니다.

## 머신마다 복원 증명

왕복해 본 적 없는 머신은 백업되어 있는 것이 아닙니다.

1. `rdc backup snapshot my-app`을 실행합니다.
2. `rdc backup manifests my-app -o json`으로 확인합니다.
3. `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`를 실행합니다.
4. 사본을 비교한 뒤 `rdc repo delete my-app-drill --yes`를 실행합니다.

실제 리포지터리는 건드리지 않습니다. 이 과정이 통과하기 전까지는 기존 백업 방식을 계속 실행하세요.

## 복구와 건져 내기

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair`는 서버가 손상된 객체를 각각 다시 읽고, 여전히 잘못되었을 때만 삭제하고, 머신의 앵커에서 셀을 다시 업로드하게 합니다. 백업이 계보를 붙들고 있는 동안에는 거부되고, 영향을 받는 스냅샷을 `failed`로 표시하며, 앵커에 청크가 없으면 0이 아닌 값으로 종료합니다. `--dry-run`은 아무것도 바꾸지 않습니다.

`--salvage`는 복구할 수 없는 스냅샷을 위한 것입니다. 새 이름으로만 복원하고, 나쁜 셀은 구멍으로 기록하고, 바이트 범위로 나열하고, `restored-damaged`와 함께 0이 아닌 값으로 종료합니다. 리포지터리의 암호화 헤더에 구멍이 있으면 이미지를 열 수 없지만, 나쁜 셀과 떨어진 파일 하나는 `--path`로 여전히 복원됩니다.

## 목록 키

스냅샷 목록은 일정이 배포될 때 CLI가 설치하는 공개 키로 봉인됩니다. `rdc backup toc-key sync my-app --dry-run`은 이를 확인하고, `--replace`는 다른 키로 교체합니다. 목록이 없는 스냅샷도 전체 복원은 됩니다.

## 실패 알림

실패한 스냅샷이나 검증, 또는 보고를 멈춘 스트림은 구독마다 하루 한 통의 요약 이메일로 계정에 도달하며, 포털 Notifications 페이지의 백업 상태 환경설정으로 제어합니다. `rdc machine health`는 실패한 검증을 보여 주고 0이 아닌 값으로 종료합니다. 목표는 자체 알림을 더합니다. [핵심 등급 백업](/ko/docs/backup-restore-critical)을 참고하세요.

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [백업 스냅샷](/ko/docs/backup-restore-snapshots)
