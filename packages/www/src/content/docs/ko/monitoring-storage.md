---
title: "모니터링: 스토리지 상태와 스크럽"
description: "스토리지 상태 보고서에서 할당량, 공유 공간, 회수 가능한 공간을 읽고 주간 데이터스토어 무결성 스크럽을 확인합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: ko
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 모니터링: 스토리지 상태와 스크럽

리포지터리는 담고 있는 데이터만큼만 디스크를 차지하며, 포크는 바뀌지 않은 데이터를 부모와 공유합니다. 스토리지 상태 보고서는 각 리포지터리가 실제로 풀에 얼마의 비용을 지우는지 보여 주고, 주간 스크럽은 조용히 일어나는 손상을 탐지합니다.

## 스토리지 상태 보고서

```bash
rdc machine status server-1 --storage-health
```

| 열 | 의미 |
|---|---|
| Quota | 리포지터리가 커질 수 있는 최대 크기 |
| Allocated | 지금 리포지터리가 풀에서 차지하는 크기 |
| Unique | 이 리포지터리만 소유한 데이터 |
| Shared | 포크 및 기타 관련 리포지터리와 공유하는 데이터 |
| Reclaimable | 더 이상 쓰이지 않는 할당 공간. [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim)이 돌려줍니다. 마운트 해제 시 `-` |
| Discards | 리포지터리 안에서 해제된 공간이 풀로 돌아가는지 여부 |
| Divergence | 리포지터리에서 이 리포지터리에만 있는 비율 |
| Frag | 단편화 점수. 참고용 |

할당량과 할당은 의도적으로 다릅니다. 할당량이 20GB이고 6GB를 저장하는 리포지터리는 풀에 약 6GB의 비용만 들므로, 할당량의 합이 풀 크기를 넘을 수 있습니다.

표 아래의 풀 요약은 사용률과 백업 스냅샷이 붙들고 있는 공간을 보여 줍니다. 백업이 실행되는 동안 그 스냅샷은 공유 데이터를 계속 참조하므로, 주기가 끝날 때까지 삭제와 trim으로 비우는 공간이 줄어듭니다. 중단된 백업의 오래된 스냅샷은 자동으로, 또는 `rdc machine prune`으로 제거됩니다. 두 번째 요약은 가상 크기, 고유 데이터, 공유 데이터, 효율을 보여 줍니다. 부모 하나에서 포크가 많이 나온 경우 효율이 100%에 가까운 것은 정상입니다.

스캔은 5초에서 15초가 걸립니다.

### 단편화에 대하여

Frag 열은 데이터베이스와 컨테이너 워크로드에서 높게 나오며, SSD에서의 읽기 속도를 예측하지 않습니다. 조각 모음 명령은 의도적으로 없습니다. 조각 모음을 하면 포크와 스냅샷이 더 이상 데이터를 공유하지 못하게 되어 풀 사용량이 부풀 수 있습니다.

## 주간 스크럽

모든 머신은 매주 일요일 머신 시간 02:00에, 최대 1시간의 무작위 지연을 두고, 유휴 I/O 우선순위로 데이터스토어 무결성 스크럽을 실행합니다. SSD에서 100GB당 약 8분을 예상하세요. 일정은 Rediacc 에이전트를 설치하거나 업데이트할 때 자동으로 설정됩니다.

마지막 결과는 `rdc machine status server-1 --system --output json`의 `scrub_status`로 나타납니다.

| 상태 | 의미 |
|---|---|
| `ok` | 마지막 스크럽에서 오류가 없었음 |
| `never_run` | 스크럽이 예약되었지만 아직 실행되지 않았음 |
| `overdue` | 마지막 스크럽이 14일보다 오래 전임 |
| `errors_found` | 체크섬 불일치. `total_errors`와 `uncorrectable`을 확인 |
| `failed` | 스크럽이 오류로 종료됨 |

단일 디스크 데이터스토어에는 두 번째 사본이 없으므로 수정할 수 없는 블록은 복구할 수 없습니다. 영향을 받은 리포지터리를 최신 백업에서 복원하세요([백업 및 복원](/en/docs/backup-restore)).

### 지금 스크럽 실행

정전이나 디스크 마이그레이션 뒤에:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

이 명령은 스크럽이 끝나면 종료되며 결과를 출력하지 않습니다. 결과는 `scrub_status`에서 확인하세요.

## 관련 문서

- [모니터링](/en/docs/monitoring)
- [리포지터리](/en/docs/repositories)
- [한도](/en/docs/limits)
