---
title: "리포지터리 리소스 한도"
description: "리포지터리의 메모리, CPU, 디스크 I/O, 프로세스 수에 상한을 두고 RAM 볼륨을 제공합니다."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: ko
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 리포지터리 리소스 한도

리포지터리에는 기본적으로 메모리, CPU, I/O 한도가 없으므로, 바쁜 리포지터리 하나가 호스트와 같은 호스트의 다른 모든 리포지터리에서 리소스를 빼앗을 수 있습니다. 한도는 리포지터리 전체에 상한을 둡니다. 컨테이너, Rediaccfile의 `up()`과 `down()`, RAM 볼륨이 모두 해당합니다.

## 한도 설정

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| 플래그 | 의미 |
|---|---|
| `--memory-max` | 메모리 상한(`10G`). 상한에 닿으면 리포지터리의 컨테이너 하나가 OOM으로 종료되며 리포지터리 밖의 것은 종료되지 않습니다 |
| `--memory-high` | 상한보다 낮은 스로틀 지점. 이를 넘으면 메모리를 더 적극적으로 회수합니다 |
| `--cpu-max` | 코어 수(`4`, `2.5`) 또는 비율(`250%`)로 지정하는 CPU 상한 |
| `--io-max` | 디스크 상한: `rbps=`, `wbps=`(초당 바이트), `riops=`, `wiops=`(초당 작업 수)의 임의의 부분 집합 |
| `--pids-max` | 프로세스 상한 |
| `--ram-volume` | RAM 볼륨의 크기(아래 참고) |
| `--clear-limits` | 모든 한도와 RAM 볼륨을 제거 |
| `--force` | 리포지터리의 현재 사용량보다 낮은 메모리 상한을 허용 |

- 값 `max`는 개별 한도 하나를 제거합니다. 예: `--memory-max max` 또는 `--io-max wbps=max`.
- 변경은 재시작 없이 실행 중인 리포지터리에 적용됩니다.
- 상한에 도달하면 가장 큰 프로세스를 가진 컨테이너만 종료됩니다. 다른 컨테이너와 다른 모든 리포지터리는 계속 실행됩니다.
- `rdc machine status`는 상한 대비 메모리 사용량, OOM 종료, RAM 볼륨을 보여 주고, 메모리 상한이 없는 모든 리포지터리를 알려 줍니다.

## 한도를 바꿀 수 있는 주체

리포지터리의 컨테이너, Rediaccfile, 터미널 세션은 한도를 읽거나 바꿀 수 없습니다. 그랜드 리포지터리의 한도를 바꾸는 AI 에이전트는 경로 권한 부여와 마찬가지로 `REDIACC_ALLOW_GRAND_REPO`가 필요합니다. 포크에는 아무것도 필요하지 않습니다.

포크는 부모의 한도와 RAM 볼륨을 물려받으므로, 상한이 있는 리포지터리의 포크는 상한 없이 실행되는 일이 없습니다.

## RAM 볼륨

`--ram-volume 8G`는 리포지터리 마운트 안의 `.ram`에 RAM 디스크를 제공합니다. 컨테이너는 다른 리포지터리 경로와 마찬가지로 그 안의 경로를 바인드합니다. 예: `./.ram/data:/var/lib/data`.

이 볼륨의 페이지는 메모리 상한에 포함되므로, 상한은 볼륨 크기보다 최소 1GB 이상 커야 합니다. `--memory-max 10G --ram-volume 8G`는 받아들여지고 `--memory-max 8G --ram-volume 8G`는 거부됩니다.

| 이벤트 | 잃는 것 |
|---|---|
| `repo down --unmount`, 계획된 재부팅 | `down()`이 저장하지 않는 모든 것 |
| 크래시, 정전, 계획되지 않은 재부팅 | 마지막 `down()` 이후의 모든 것 |
| 백업 또는 포크 | 볼륨은 이미지의 일부가 아닙니다. 포크의 `up()`은 부모의 마지막 저장본에서 복원합니다 |

볼륨이 마운트된 동안 `up()`과 `down()`은 `REDIACC_RAM_DIR`를 받습니다. 패턴은 이렇습니다. `up()`에서는 `$REDIACC_RAM_DIR/.restored`가 없을 때만 저장된 데이터를 `$REDIACC_RAM_DIR`에 복원하고 그 표지를 만듭니다. `down()`에서는 서비스를 멈춘 뒤 데이터를 리포지터리 안의 저장 디렉터리로 복사해 둡니다.

## 포크 송신

`--egress <policy>`는 포크가 네트워크에서 닿을 수 있는 대상을 정합니다. `none`, `registry`, `open`, 또는 쉼표로 구분한 호스트 목록입니다. `--egress-shells bound|exempt`는 터미널과 VS Code 셸이 그 정책을 따를지 선택합니다.

## 관련 문서

- [리포지터리](/ko/docs/repositories)
- [스토리지와 크기 조정](/ko/docs/repositories-storage)
- [서비스](/ko/docs/services)
