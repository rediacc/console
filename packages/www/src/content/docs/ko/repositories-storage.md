---
title: "리포지터리 스토리지와 크기 조정"
description: "리포지터리 크기를 조정하고, trim으로 해제된 공간을 풀에 돌려주고, 머신이 리포지터리를 자동으로 늘리고 trim하게 합니다."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: ko
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 리포지터리 스토리지와 크기 조정

리포지터리의 크기는 할당이 아니라 최댓값입니다. 리포지터리는 실제로 기록된 데이터만큼만 데이터스토어 공간을 사용합니다. 세 가지 도구가 이를 관리합니다. 최댓값을 위한 resize, 해제된 블록을 풀에 돌려주는 trim, 둘을 모두 자동으로 하는 크기 정책입니다.

## 크기 조정

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand`는 리포지터리가 마운트된 동안 동작하며 줄일 수 없습니다. `repo resize`는 먼저 리포지터리를 언마운트해야 합니다(`rdc repo down my-app --unmount`).

## trim으로 공간 회수

리포지터리 안의 파일을 삭제하면 그 리포지터리 안에서만 공간이 비워집니다. `repo trim`은 그 블록을 공유 데이터스토어 풀에 온라인으로, 다운타임 없이 돌려줍니다.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- 활성 백업 중인 리포지터리는 백업이 그 블록을 여전히 참조하므로 건너뛰고 보고합니다.
- 첫 번째 trim 직후의 두 번째 trim은 0바이트를 보고합니다. 정상입니다.
- `--docker`는 태그가 있는 이미지를 절대 제거하지 않습니다. `--docker-volumes`는 사용하지 않는 볼륨까지 제거해 데이터가 삭제되므로 CLI에서만 쓸 수 있습니다. `--docker`는 백업 중에도 실행됩니다.

리포지터리의 Docker 스토리지를 더 깊이 정리하려면 `rdc repo prune`을 사용하세요(`--apply`를 주기 전까지는 드라이 런).

## 자동 크기 정책

정책은 온라인 자동 확장과 예약된 trim을 켭니다. 머신은 몇 분마다 정책을 적용합니다.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| 플래그 | 의미 | 기본값 |
|---|---|---|
| `--auto-grow` | 파일 시스템이 임계값을 넘으면 온라인으로 확장 | 꺼짐 |
| `--max-quota` | 자동 확장의 상한. `--auto-grow`에 필수: 설정하는 것은 풀을 초과 할당하는 데 동의한다는 뜻 | 없음 |
| `--grow-threshold` | 확장을 일으키는 파일 시스템 사용률(%) | 85 |
| `--grow-step` | 단계별 증가량: 절대값(`10G`) 또는 비율(`20%`) | 20% |
| `--grow-when-free-bytes` | 여유 공간이 이 크기 아래로 떨어져도 확장 | 꺼짐 |
| `--auto-trim` | 예약된 trim 실행 | 꺼짐 |
| `--trim-interval` | trim 사이의 최소 시간 | 24 |

보호 장치:

- 풀의 여유 공간이 예비분 아래이면 자동 확장은 거부됩니다.
- 자동 확장은 같은 리포지터리의 두 번 확장 사이에 대기하며 `--max-quota`를 넘지 않습니다.
- 자동으로 줄어드는 것은 없습니다. 최댓값을 줄이는 것은 리포지터리를 마운트 해제한 상태에서 수행하는 수동 `repo resize`로 남습니다.
- 리포지터리별 설정은 머신 전체 기본값을 재정의하며, 반복한 `policy set`은 넘긴 플래그만 바꿉니다.

같은 명령이 [리소스 한도](/en/docs/repositories-limits)도 설정합니다.

## 관련 문서

- [리포지터리](/en/docs/repositories)
- [정리](/en/docs/pruning)
- [모니터링](/en/docs/monitoring)
