---
title: "예약 백업"
description: "이름 있는 백업 전략을 정의하고, 머신에 묶고, 머신의 일정으로 배포하고, 백업을 실행, 확인, 취소합니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: ko
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 예약 백업

전략은 백업 모드, 선택적 대역폭 제한, 리포지터리 필터, 보존 정책이 있는 이름 있는 일정입니다. 전략은 머신에 묶이며, 배포하면 묶인 전략이 머신의 예약 타이머가 됩니다.

흔한 구성은 모든 원본 리포지터리에 대한 매시간 핫 전략과, [애플리케이션 일관성 스냅샷](/ko/docs/backup-restore-cold)이 필요한 리포지터리를 위한 매주 콜드 전략입니다. 공유되는 셀은 한 번만 저장됩니다.

## 전략 정의

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| 옵션 | 효과 |
|--------|--------|
| `--destination <name>` | 대상의 레이블. 저장소를 고르려면 `--target <storeId>`를 추가합니다. [백업 대상](/ko/docs/backup-destinations)을 참고하세요 |
| `--cron <expression>` | `"0 2 * * *"` 같은 일정 |
| `--mode <hot\|cold>` | 백업 모드 |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | 업로드, 디스크 읽기, CPU 상한. `none`은 마지막 둘을 해제 |
| `--include <repos>`, `--exclude <repos>` | 쉼표로 구분한 필터. 하나를 설정하면 다른 하나가 해제되며, `none`은 필터를 해제 |
| `--include-forks`, `--no-include-forks` | 전략이 다루는 모든 리포지터리의 포크도 백업. 기본값은 꺼짐 |
| `--retention <spec>` | 예: `last=7,daily=7,weekly=4,monthly=6`. `none`은 제거. 적용되는 앱은 [정책 선언](/ko/docs/backup-restore-retention#declare-a-policy)을 참고하세요 |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | [핵심 등급 백업](/ko/docs/backup-restore-critical)을 참고하세요 |
| `--enable`, `--disable` | 전략을 켜거나 끔 |

알 수 없는 이름은 전략을 저장할 때 거부됩니다.

`rdc backup strategy list`와 `rdc backup strategy show <name>`으로 나열하고 확인합니다. `rdc backup strategy remove <name>`으로 제거하며, 모든 머신에서 빼려면 `--unbind`를, 대상 하나만 제거하려면 `--destination <name>`을 추가합니다.

## 원본과 포크

전략은 원본을 백업합니다. 포크는 작업용 사본이므로 백업은 선택 사항입니다. `--include`가 없으면 전략은 구성에 기록된 포크를 제외한 데이터스토어의 모든 것을 다룹니다. 구성이 알지 못하는 리포지터리는 계속 대상에 포함됩니다.

| 백업할 대상 | 사용 |
|------------|-----|
| 원본 하나 | `--include orders` |
| 포크 하나 | `--include orders:test` |
| 원본과 그 포크 | `--include 'orders:*'` |
| 모든 포크 | `--include-forks` |

`--include`는 전략의 대상을 나열한 이름으로 제한합니다. 모든 것을 다루는 전략에 포크 하나를 추가하려면 `--repo-rpo orders:test=24h`로 그 포크에 목표를 지정하거나 두 번째 전략을 사용하세요. `--exclude orders`은 원본을 제외하고, `--exclude 'orders:*'`는 그 포크도 제외합니다.

컴퓨터에서 rdc로 포크를 만들거나, 삭제하거나, 승격하면 배포된 일정이 갱신됩니다. 호스팅 서비스를 통해 실행한 명령 뒤에, 백업이 실행 중일 때, 타이머에 계정 서버가 지정되어 있지 않을 때는 일정이 그대로 유지됩니다. 이 경우 rdc가 이를 알려 주며, `rdc backup schedule -m server-1`로 갱신합니다. 승격한 뒤에도 원본의 백업은 유지되며, 이후로는 승격된 데이터가 백업됩니다.

원본이 삭제되거나 구성에서 포크의 이름이 바뀌면, 그 포크가 원본이 되었는데도 타이머가 계속 제외할 수 있습니다. `rdc backup status`는 이런 앱의 이름을 알려 주고 코드 1로 종료됩니다.

rdc 4.0.1로 배포한 일정은 포크도 백업합니다. 업데이트한 뒤, 그 일정을 배포한 구성에서 `rdc backup schedule -m server-1`을 한 번 실행하세요. 실행하면 먼저 계속 백업되는 원본과 제외되는 포크가 출력되며, `--dry-run`은 아무것도 바꾸지 않고 같은 내용을 출력합니다. 그때까지 백업되던 포크는 id와 함께 경고에 이름이 표시됩니다. 다른 구성에서는 그중 하나가 원본일 수 있기 때문입니다. 이미 저장된 스냅샷은 삭제되지 않습니다.

`--include-forks`를 사용하기 전에 구성을 공유하는 모든 컴퓨터에서 rdc를 업데이트하세요. rdc 4.0.1은 구성을 저장할 때 이 설정을 버립니다.

## 묶기와 배포

머신에 묶이지 않은 전략은 배포되지 않습니다. 묶기는 로컬 구성만 바꾸므로 배포하기 전까지 머신은 그대로입니다.

1. 묶기: `rdc backup strategy bind hourly-hot --machine server-1`. `unbind`로 되돌립니다.
2. 미리 보기: `rdc backup schedule -m server-1 --dry-run`. 각 전략이 `created`, `updated`, `unchanged`, `removed`로 나열됩니다.
3. 배포: `rdc backup schedule -m server-1`. 전략이나 묶기가 바뀔 때마다 다시 실행하세요. 마지막 전략을 비활성화하거나 묶기를 해제한 뒤에는 이 명령이 머신에서 타이머를 제거합니다. 그전까지 타이머는 계속 실행됩니다. 이 명령은 먼저 확인을 요청합니다. 이 작업은 해당 머신의 예약된 백업을 모두 중지하며, 다른 구성의 타이머도 똑같이 보일 수 있기 때문입니다. 스크립트에서는 `--adopt-origin`으로 확인합니다.

배포는 내용이 바뀐 일정만 건드리므로 반복해도 아무 일도 일어나지 않습니다. 바뀔 전략의 백업이 실행 중이면 배포가 취소하거나 `--force`를 주라는 힌트와 함께 멈추며, `--force`는 실행을 죽이지 않고 다음 틱에 변경을 적용합니다. `--reset-failed`는 배포가 성공한 뒤 머신에 남은 이전 실패 실행 기록을 지우며 기본값은 꺼짐이므로 이전 실패가 알림에 계속 보입니다.

배포할 때 새 타이머를 머신에 있는 타이머와 비교합니다. 백업 빈도가 줄어드는 원본을 모두 알려 주며, 변경 전후의 가장 긴 간격 또는 주당 백업 횟수를 함께 보여 줍니다. 한 시간 안의 여러 백업은 하나로 셉니다. 사람에게는 알려 주고 배포를 계속하며, AI 에이전트는 거부됩니다. 머신에서 `systemctl edit`로 직접 설정한 시각은 그대로 유지되며 비교 대상이 아닙니다.


## 실행, 확인, 취소

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run`은 타이머가 배포되지 않았어도 지금 백업을 시작합니다. `status`는 타이머, 최근 결과, 대상마다 한 행을 보여 주며, 자체 백업이 중단된 모든 리포지터리의 이름을 알려 줍니다. 어떤 일정에도 포함되지 않은 포크는 선택 사항으로 나열되며 문제로 보지 않습니다. 전략 이름을 생략하면 모든 전략에 작용합니다.

## 큰 리포지터리는 잦은 전략에서 제외

다시 만들 수 있는 큰 리포지터리나 백업이 간격보다 오래 걸리는 리포지터리는 `--include`를 통해 주간 전략에 넣어야 합니다. 초과한 실행은 그동안 발동한 모든 타이머를 버리기 때문입니다([콜드 스냅샷](/ko/docs/backup-restore-cold)). 원본 소스만 백업해도 충분한 경우가 많습니다.

## 풀 공간과 중단

모든 실행은 순간의 데이터스토어 스냅샷에서 작업하므로, 리포지터리가 계속 쓰는 동안에도 데이터가 일관됩니다. 실행이 끝날 때까지 그 스냅샷이 공유 블록을 붙들고 있으므로 삭제와 [trim](/ko/docs/repositories-storage#reclaim-space-with-trim)으로 비워지는 공간이 줄어듭니다. [스토리지 상태 보고서](/ko/docs/monitoring#storage-health)가 얼마나 붙들려 있는지 보여 줍니다. 중지나 재부팅은 전송을 중단하며, 다음 실행은 이미 저장된 셀부터 이어서 진행합니다.

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [백업 대상](/ko/docs/backup-destinations)
- [보존과 스토리지](/ko/docs/backup-restore-retention)
