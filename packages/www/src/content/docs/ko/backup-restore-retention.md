---
title: "백업 보존과 스토리지"
description: "스냅샷 이력을 얼마나 보관할지 선언하고, 파괴적인 요청을 지연시키고, 사용 중인 스토리지와 대기 중인 스토리지를 읽습니다."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: ko
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# 백업 보존과 스토리지

서버가 청크 저장소에 대한 보존을 강제하므로 클라이언트 측 정리가 필요 없습니다. 정책은 리포지터리 계보에 속합니다. 리포지터리와 그 포크는 하나의 이력을 공유하며, 이름에 설정한 정책이 그 가족 전체를 다룹니다. 각 백업 스트림(머신 하나의 리포지터리 하나)도 개별적으로 보호되므로, 보존이 스트림의 최신 스냅샷이나 현재 앵커를 제거하는 일은 없으며, 이력을 정리하는 포크가 다른 스트림의 하한을 소모할 수도 없습니다.

선언된 정책이 없으면 서버나 요금제의 기본값이 적용됩니다.

## 정책 선언

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. `rdc backup retention my-app`으로 적용 중인 정책과 그 출처를 읽습니다. 이름을 생략하면 이 명령은 설정된 정책만 나열하며, 앱과 그 포크는 한 줄에 표시됩니다.
2. `preview`를 실행해 다음 정리에서 삭제될 대상과 확보될 공간을 확인합니다. 아무것도 삭제되지 않습니다.
3. 규칙을 하나 이상 주고 `set`을 실행합니다. `set`은 모든 규칙을 교체하므로 매번 정책 전체를 넘겨야 하며, 규칙 없는 `set`은 거부됩니다.
4. `clear`를 실행해 기본값으로 되돌립니다. 그러면 기본값이 적용되며, 기본값은 더 오래된 백업도 삭제합니다. 지연 파기 기간이 있으면 변경이 나중에 적용될 수 있습니다.

| 규칙 | 보관하는 것 |
|------|-------|
| `--keep-last <n>` | 가장 최근 스냅샷 |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | 그 개수만큼의 기간 각각에서 가장 최근 스냅샷 |
| `--keep-within <duration>` | `24h`처럼 스트림의 최신 스냅샷으로부터 그 기간 안의 모든 스냅샷 |
| `--stream <id>` | 정책을 스트림 하나에 적용 |

전략은 자신의 리포지터리에 대한 정책을 가질 수 있습니다. `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`이며 `--retention none`은 이를 제거합니다. 정책은 전략 자체가 다루는 앱에 적용됩니다. 포크만 다루는 전략은 정책을 설정하지 않습니다. 포크는 자기 앱과 이력을 공유하기 때문입니다. 같은 이유로 앱에 설정한 정책은 그 포크의 오래된 백업도 제거합니다.

정책이 서로 다른 두 전략이 같은 앱을 다루면 어느 정책도 전송되지 않으며, `rdc backup schedule`이 두 전략의 이름을 알려 줍니다. 두 전략에 같은 `--retention`을 지정하거나, 한쪽에서 그 앱을 빼거나, `retention set`으로 앱 자체에 정책을 설정하세요. 이미 적용 중인 정책은 그때까지 유지되며, `rdc backup retention clear my-app`은 기본값으로 되돌립니다.

검사를 통과한 가장 최신 스냅샷도 보호됩니다. [검증과 복구](/ko/docs/backup-restore-verify)를 참고하세요.

스냅샷 하나는 `rdc backup snapshots delete my-app <snapshot-id>`로 삭제합니다. 그것만 사용하던 데이터는 [삭제 지연](#delayed-destruction)이 끝나고 7일 후에 제거됩니다. 포크의 스냅샷은 해당 앱의 이름으로는 삭제가 거부되므로, `my-app:test`처럼 포크를 지정합니다. 스냅샷의 리포지터리가 더 이상 구성에 없으면, 사람이 터미널에서 해당 id를 입력해 삭제합니다.

## 리포지터리를 삭제한 후

| 삭제한 대상 | 해당 클라우드 백업 |
|---------|-------------------|
| 앱 (사람이 패스키로 승인해 삭제) | 머신이 디스크를 놓은 지 7일이 지나는 시점과 [삭제 지연](#delayed-destruction)이 끝나는 시점 중 더 늦은 때까지 그대로 남습니다. 그런 다음 각 스트림의 최신 3개만 90일 동안 보관된 뒤 만료됩니다 |
| 앱 (스크립트나 AI가 삭제했거나 그 승인 없이 삭제) | 그대로 남아 요금제 할당량에 포함되며, 사람이 삭제할 때까지 유지됩니다 |
| 앱 (`rdc repo delete my-app --now --purge-backups`로 삭제) | 지연이 끝날 때 모두 삭제되며, 그 포크의 백업도 삭제됩니다. 사람만 할 수 있습니다. 스크립트에서는 앱은 삭제되지만 백업은 남으며, 명령은 백업을 삭제하는 명령을 알려 주는 오류로 끝납니다 |
| 포크 | 그대로 남아 요금제 할당량에 포함되며, 사람이 삭제하거나 앱의 보존 정책이 제거할 때까지 유지됩니다 |

머신은 앱의 디스크를 최소 7일 동안 보관하며, `--now`를 사용하면 보관하지 않습니다.

삭제한 포크의 스냅샷은 해당 앱의 스냅샷과 함께 저장됩니다. 위에서처럼 사람이 하나씩 삭제합니다. `rdc backup purge my-app`은 삭제 지연이 끝날 때 그 앱의 모든 백업과 함께 이 스냅샷 전부를 한꺼번에 삭제합니다.

### 앱이 이미 삭제된 경우

`--now`로 삭제한 후에는 `rdc backup purge my-app`이 여전히 작동합니다. 그 밖의 방법으로 삭제한 후에는 앱 이름이 더 이상 구성에 없으므로 id로 백업을 삭제합니다.

```bash
rdc backup purge --lineage <id>
```

1. 삭제 명령의 출력에서 id가 포함된 명령을 가져오거나, 그 명령을 알려 주는 `rdc backup purge my-app`을 실행합니다. `rdc backup usage`에도 id가 나열됩니다.
2. 명령이 요청하면 id를 한 번 더 입력합니다.
3. 지연이 끝나기 전에 되돌리려면 같은 명령을 `--cancel`과 함께 실행합니다.

앱의 포크가 아직 구성에 있으면 포크의 백업도 함께 삭제되며, 터미널에서 사람만 할 수 있습니다. 백업이 없어도 머신이 디스크를 보관하는 동안에는 `rdc repo undelete`로 앱을 되살릴 수 있습니다.

## 지연된 파기

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D`일(0에서 30, 기본값 7)의 기간이 있으면 스냅샷 삭제, 리포지터리 퍼지(`rdc backup purge`), 더 적게 보관하는 보존 변경은 모두 `D`일을 기다리며, 그때까지 `undelete`나 `purge --cancel`로 되돌릴 수 있습니다. 삭제된 스냅샷은 대기하는 동안에도 계속 복원되며, 소유자와 관리자에게 즉시 알림이 갑니다. 더 많이 보관하는 변경은 즉시 적용됩니다. 퍼지는 기간이 끝날 때 데이터를 삭제합니다. 스냅샷 삭제나 더 적게 보관하는 변경 후에는 데이터가 요청 후 `D + 7`일에 제거됩니다.

제한: 기간을 강제하는 것은 오브젝트 스토어가 아니라 계정 서버이므로 WORM 스토리지가 아닙니다. 이를 끝까지 기다리는 소유자나 관리자, 또는 대상이 하나뿐일 때 스토리지 자체의 손실로부터는 보호하지 않습니다.

## 사용 중인 스토리지와 대기 중인 스토리지

`rdc backup usage`는 두 가지 수치를 보고합니다. Live는 보관 중인 스냅샷이 복원할 수 있는 양이며 요금제 할당량에 포함되는 것은 이것뿐입니다. Waiting은 어떤 보관 스냅샷도 더 이상 이름을 대지 않는 스토리지로, 삭제 전에 7일의 유예 동안 유지되며 과금되지 않습니다.

대기 중인 스토리지의 상한은 요금제 할당량의 두 배입니다. 상한을 넘으면 60분 이내에 커밋한 스트림은 줄어들 때까지 새 업로드가 거부되고, 그 실행은 [보호 목표](/ko/docs/backup-restore-critical)를 놓칩니다. 매시간 또는 더 느리게 실행되는 스트림은 거부되지 않습니다. `rdc backup reconcile --check`는 저장 바이트 원장을 저장소와 비교하며 다르면 1로 종료합니다.

## 관련 문서

- [백업 및 복원](/ko/docs/backup-restore)
- [정리](/ko/docs/pruning)
- [백업 대상](/ko/docs/backup-destinations)
