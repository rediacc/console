---
title: "정리"
description: "고아가 된 데이터스토어 산출물, 알 수 없는 리포지터리 이미지, 로컬 구성의 잔여물을 제거해 디스크 공간을 회수하고 상태를 일관되게 유지합니다."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: ko
sourceHash: "7c2b30b2192c07b9"
sourceCommit: "acddfe6cb9247745decc8bf6dbffd4c171f867f4"
---

# 정리

정리는 더 이상 실제 리소스와 일치하지 않는 상태를 제거합니다. 두 명령이 두 범위를 다루며 서로 없이도 실행됩니다. 둘 다 기본적으로 변경을 적용하므로 먼저 `--dry-run`을 실행하세요. 드라이 런은 머신에도 구성에도 아무것도 쓰지 않습니다.

| 명령 | 정리하는 것 |
|---|---|
| `rdc machine prune <machine>` | 머신의 데이터스토어 산출물과, 선택적으로 고아가 되었거나 알 수 없는 리포지터리 이미지 |
| `rdc config prune` | 로컬 구성의 잔여물: 인증서 캐시, 만료된 보관본, 끊어진 참조 |

청크 저장소의 스냅샷은 여기서 정리되지 않습니다. 서버가 [보존 정책](/ko/docs/backup-restore-retention)에 따라 정리합니다. 실행 중인 리포지터리 안의 공간을 회수하려면 [`rdc repo trim`](/ko/docs/repositories-storage#reclaim-space-with-trim)을 사용하세요.

## 머신 정리

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

기본 실행은 삭제된 리포지터리가 남기는 것을 정리합니다. 빈 마운트 디렉터리, 오래된 잠금 파일, 강제 종료된 백업 실행의 스냅샷, 고아 VS Code 샌드박스, 고아 방화벽 체인, 더 이상 활성이 아닌 리포지터리의 고아 SSH `authorized_keys` 항목입니다. 일부 범주가 다른 범주를 드러내므로 두 번째 실행이 연쇄를 잡아냅니다. 깨끗한 데이터스토어에서는 드라이 런이 `No orphaned resources found. Datastore is clean.`으로 끝납니다.

### 리포지터리 이미지 삭제

옵트인 플래그 두 개는 리포지터리 이미지도 삭제합니다. 둘 다 먼저 확인합니다. 머신에서 마운트되었거나 실행 중인 리포지터리는 보고하고 건너뛰며, `--force-delete-mounted`가 이를 재정의합니다.

- `--orphaned-repos`는 거칩니다. `~/.config/rediacc/`의 어떤 구성 파일에도 이름이 없는 이미지를, 다른 도구가 만든 포크까지 모두 삭제합니다.
- `--prune-unknown`은 정밀하며 일상적인 정리에 알맞은 선택입니다. 그 구성 파일 어디에도 없고 머신의 상태 미러에 포크 표시가 없는 이미지만 삭제합니다.

구성에 이름이 있는 이미지는 절대 삭제되지 않으며, 구성에 있는 포크가 갈라져 나온 부모 이미지도 삭제되지 않습니다. 이런 부모를 제거하려면 먼저 그 포크를 삭제하세요. 실행 결과에 해당 포크의 이름이 표시됩니다. `--force`는 보관된 이미지의 유예 기간만 끝냅니다. 어떤 확인 질문도 건너뛰지 않습니다. 계정 서버에 저장된 구성은 서버의 사본과 로컬 파일을 모두 읽으므로, 아직 업로드하지 않은 로컬 편집도 반영됩니다. 읽을 수 없는 구성이 있으면 `--force`를 주더라도 실행이 거부되며, 명령은 0이 아닌 코드로 종료됩니다.

각 삭제 직전에 머신과 모든 구성을 다시 읽습니다. 그사이에 마운트, 복원 또는 등록된 이미지는 건너뛰며, 실행 결과에 이유가 표시됩니다. 도중에 구성을 더 이상 읽을 수 없게 되면 실행이 멈추고, 삭제한 것과 남긴 것을 JSON 출력에서도 보고한 뒤 코드 1로 종료됩니다.

웹 콘솔에서, 그리고 `rdc serve`를 통해 실행하면 구성 하나만 읽습니다. 그 구성이 직접 보관한 이미지를 나열하며 아무것도 삭제하지 않습니다. 삭제하려면 컴퓨터에서 `rdc`로 명령을 실행하세요.

### 3단계: `--prune-unknown`(정밀)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

상태 미러가 생기기 전에 만들어져 이후 다시 마운트되지 않은 리포지터리는 무엇이든 `rdc repo list -m`에서 `unknown`으로 표시됩니다. 삭제하기 전에 드라이 런을 검토하세요.

실행하면 각 이미지의 GUID, 크기, 경과 기간과 읽은 구성이 나열됩니다. 다른 컴퓨터의 구성은 여기에 포함되지 않으므로, 그중 하나가 사용하는 이미지가 목록에 있을 수 있습니다.

## 구성 정리

`rdc config prune`은 SSH 없이 로컬 구성 파일에서만 동작합니다. 세 가지 영역을 정리합니다.

1. 리포지터리, 머신, GUID가 더 이상 구성에 없는 **인증서 캐시 항목**.
2. 삭제한 지 90일이 지난 **만료된 보관 리포지터리**. 더 최근의 항목은 유지되고 남은 일수와 함께 보고됩니다. 각 항목에 해당 리포지터리의 백업을 여는 디스크 키가 들어 있기 때문입니다.
3. **끊어진 참조**: 더 이상 없는 전략에 묶인 머신, 더 이상 없는 리포지터리를 지정한 전략 필터. 백업 전략의 `--include` 목록에 있는 리포지터리는 삭제된 경우나 확인 질문을 거친 뒤에만 목록에서 빠집니다. 이름이 바뀐 앱이 백업을 잃게 되기 때문입니다. 새 이름이 확실하면 목록이 이를 따라갑니다. 빈 목록은 모든 원본을 뜻하므로, 목록의 마지막 이름은 항상 남습니다.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| 플래그 | 효과 |
|------|--------|
| `--purge-archived` | 유예와 관계없이 보관된 모든 리포지터리를 디스크 키와 함께 삭제. 이 리포지터리들의 백업을 더 이상 열 수 없게 됩니다. 먼저 확인하며 에이전트는 거부됩니다 |
| `--orphan-repos` | 어떤 머신에도 배치되지 않은 리포지터리 항목을 제거. 자격 증명이 영구히 사라지므로 먼저 `rdc config reconcile`을 실행하세요 |
| `--gone-machine-repos` | 더 이상 구성에 없는 머신에 배치된 항목을 보관. 이 영역만 선택 |

활성 리소스, 자격 증명, 계정 블록, 알려진 호스트는 절대 건드리지 않습니다.

## 마이그레이션: 상태 미러 보충

`--prune-unknown` 뒤의 미러는 포크할 때와 리포지터리 상태를 저장할 때마다 기록되므로, 다시 마운트된 적 없는 레거시 리포지터리에는 없습니다. 보충은 머신에서 하는 운영자 작업입니다. `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`

## 안전

- **여러 구성.** 두 플래그 모두 컴퓨터의 모든 구성 파일을 읽으므로 `production.json`의 리포지터리는 `staging.json`에 대한 정리에서도 살아남습니다. 오래된 구성은 그 보호를 잃습니다.
- **보관된 항목.** `--archive-config`로 제거한 리포지터리는 90일 동안 `rdc repo admin archive restore <guid>`로 복원할 수 있으며, 백업도 그동안 보관됩니다. 그 뒤에는 두 정리 명령이 모두 항목을 삭제합니다.
- **이미지의 유예 기간.** `--force`를 주지 않는 한, 두 플래그 모두 보관된 리포지터리의 이미지를 머신에 7일 동안 남겨 둡니다. `--grace-days`가 `defaults.pruneGraceDays`보다 우선하고, 이것이 7보다 우선합니다. 기본값은 `rdc config field set --pointer /defaults/pruneGraceDays --new 14`로 설정합니다. 90일은 줄어들지 않습니다. 컴퓨터와 머신의 시계가 다르면 더 이른 시각을 기준으로 합니다.
- **머신 전체와 데이터스토어 전체.** `rdc machine deprovision`과 `rdc datastore delete`는 내부에 현재 구성에 이름이 없는 이미지가 있는 동안, 또는 이미지를 나열할 수 없을 때 거부됩니다. `--force`를 주어도 달라지지 않습니다. 사라졌거나 더 이상 응답하지 않는 머신은 `rdc machine remove`로 구성에서 제거하며, 이 명령은 아무것도 삭제하지 않습니다.

## 관련 문서

- [보존과 스토리지](/ko/docs/backup-restore-retention)
- [리포지터리](/ko/docs/repositories)
- [백업 다운로드](/ko/docs/backup-download)
