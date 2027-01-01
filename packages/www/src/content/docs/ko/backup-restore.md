---
title: "백업 및 복원"
description: "암호화된 리포지터리를 청크 스토리지로 스냅샷합니다. 바뀐 셀만 업로드되고 모든 스냅샷이 곧바로 복원되며, 다른 머신에 사본을 둘 수도 있습니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: ko
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 백업 및 복원

Rediacc는 암호화된 리포지터리를 백업하고 같은 머신이나 다른 머신에서 복원합니다. 머신을 떠나는 것은 암호문이며, 복원하려면 구성에 있는 리포지터리의 디스크 키가 필요합니다.

독립된 두 경로가 있습니다. 한 방식으로 백업된 리포지터리가 다른 방식으로 백업된 것은 아닙니다.

| 경로 | 명령 | 용도 |
|------|---------|-----|
| 청크 스토리지로의 스냅샷 | `rdc backup snapshot` | 되돌아갈 이력. 주된 경로 |
| 다른 머신의 사본 | `rdc repo push`, `rdc repo pull` | 직접 통제하는 하드웨어에 두는 현재 상태. 클라우드 계정 없음 |

## 스냅샷 만들기

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

첫 실행은 기록된 모든 셀을 업로드합니다. 이후 실행은 저장소에 아직 없는 셀만 업로드하며, 모든 스냅샷은 증분 체인 없이 곧바로 복원됩니다. 스냅샷에는 머신이 접근할 수 있는 계정 서버와 라이선스가 있는 리포지터리가 필요하며, 없으면 `--dry-run`을 포함해 명령이 거부됩니다. [스냅샷](/ko/docs/backup-restore-snapshots)을 참고하세요.

## 복원

`rdc backup restore`는 백업을 실행 가능한 리포지터리로 바꿉니다. 청크 스토리지와, 푸시가 머신에 남긴 사본에 같은 명령을 사용합니다.

**복구의 첫 번째 규칙:** 고객의 유일한 사본에서 직접 작업하지 마세요. 먼저 사본을 만들고 새 위치에 복원하세요.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. `rdc backup manifests my-app -o json`으로 전체 스냅샷 id를 나열합니다. 표에는 짧은 형태가 표시됩니다. 목록에는 해당 리포지터리의 포크와 이전에 있던 머신의 스냅샷도 각각의 리포지터리, 머신과 함께 표시됩니다.
2. `--at`으로 시점을 고릅니다. 스냅샷 id 또는 RFC 3339 시각을 받습니다. 시각은 그 시점 이전에 이 머신에서 만든 이 리포지터리의 가장 최근 스냅샷으로 해석되며, 그보다 앞선 스냅샷이 없는 시각은 거부됩니다. 복원은 무엇이든 읽기 전에 스냅샷이 어느 리포지터리, 어느 머신, 어느 시각의 것인지 알려 줍니다. 스냅샷이 포크처럼 다른 리포지터리의 것이면 먼저 묻고, 터미널이 없으면 중단합니다.
3. `--as`로 결과의 이름을 정합니다. 새 이름으로 하는 복원은 아무것도 덮어쓰지 않으며, 이미 있는 이름은 거부됩니다.
4. 전송 후 리포지터리를 배포하려면 `--up`을 추가합니다.

무엇이든 놓기 전에 복원은 구성에 있는 디스크 키로 조립된 이미지를 시험 삼아 엽니다. 실패하면 아무것도 놓지 않고 재시도를 위해 다운로드를 보관해 둡니다. `--allow-unopenable`은 디스크 키가 바뀌기 전의 이미지를 놓습니다.

Rediacc에 저장된 시크릿은 복원해도 돌아오지 않습니다. `--up`을 빼고 복원한 뒤 `rdc repo secret set <repo> --key <KEY> --value - --current ""`로 다시 설정하고 `rdc repo up <repo>`로 리포지터리를 시작하세요. [리포지터리 시크릿](/ko/docs/repositories-secrets)을 참고하세요.

| 플래그 | 효과 |
|------|--------|
| `--from <storeId>` | 이름을 지정한 저장소 하나만 읽으며 대체 수단 없음. [백업 대상](/ko/docs/backup-destinations)을 참고하세요 |
| `--any-stream` | `--at`과 함께 쓰면 포크와 다른 머신의 백업도 나열하고 어느 것을 사용할지 묻습니다. 터미널이 없으면 목록을 보여 주고 중단하며, 스냅샷 id와 함께 쓰면 다른 리포지터리를 뜻한다는 확인이 됩니다 |
| `--path <file-or-dir>` | `--at`과 함께 그 경로만 복원 |
| `--to <dir>` | `--path`와 함께 놓을 위치 |
| `--no-seed` | 모든 청크를 저장소에서 가져오며, 저장소를 읽을 수 있음을 증명 |
| `--salvage` | `--as`와 함께 잃어버린 청크를 넘겨 계속. [검증과 복구](/ko/docs/backup-restore-verify)를 참고하세요 |

[구성 스토리지](/ko/docs/config-storage)는 새 머신에서 디스크 키를 되찾게 해 줍니다.

백업은 해당 리포지터리의 디스크 키가 있어야만 열립니다. 계정은 그 디스크 키를 읽을 수 있는 형태로 갖지 않습니다. 디스크 키는 리포지터리를 만든 워크스테이션의 구성에 있습니다.

- **구성 스토리지가 있는 경우.** `rdc auth login`, 이어서 `rdc vault enable`을 실행하고, 새 머신을 추가한 뒤 복원합니다. 스토리지는 잠금 해제 키 또는 복구 코드로 엽니다.
- **없는 경우.** 이전 워크스테이션의 구성 파일이나 그 파일의 백업을 구성 디렉터리에 복사하고 `--config <name>`으로 지정합니다. 남은 사본이 하나도 없으면 아무도 백업을 열 수 없습니다. 분실하기 전에 `rdc vault enable`을 실행해 두었다면 이런 상황을 막을 수 있습니다.

## 보존

서버는 리포지터리 계보별 보존 정책에 따라 스냅샷을 정리합니다. `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`로 정책을 선언하세요. 규칙, 미리 보기, 지연 삭제는 [보존과 스토리지](/ko/docs/backup-restore-retention)에 있습니다.

## 호스팅 백업 스토리지

포털의 `/account/backup-storage` 스토리지 페이지는 요금제 허용량 대비 호스팅 백업 사용량과 이를 쓰는 리포지터리를 보여 줍니다. 무료 라이선스의 머신에는 호스팅 백업이 없습니다. 허용량을 넘으면 기존 백업은 유지되고, 사용량이 줄거나 요금제가 커질 때까지 새 업로드가 차단됩니다.

## 이 섹션의 내용

- [스냅샷](/ko/docs/backup-restore-snapshots): 동작 방식, 비용, 한도.
- [콜드 스냅샷](/ko/docs/backup-restore-cold): 애플리케이션 일관성 실행.
- [머신 간 복사](/ko/docs/backup-restore-machine-copy): 푸시, 풀, 마이그레이션.
- [보존과 스토리지](/ko/docs/backup-restore-retention): 정책, 지연 삭제, 사용량.
- [검증과 복구](/ko/docs/backup-restore-verify): 단계, 디스크 키 점검, 건져 내기.
- [핵심 등급 백업](/ko/docs/backup-restore-critical): 목표, 훅, 셀 크기.
- [예약 백업](/ko/docs/backup-restore-schedules): 전략과 타이머.

## 관련 문서

- [백업 대상](/ko/docs/backup-destinations)
- [백업 다운로드](/ko/docs/backup-download)
- [정리](/ko/docs/pruning)
