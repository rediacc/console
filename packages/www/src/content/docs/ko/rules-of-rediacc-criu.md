---
title: "라이브 마이그레이션 규칙"
description: "이 버전에서는 컨테이너의 메모리가 저장되지 않습니다. --checkpoint가 무엇을 하는지, 그리고 이것이 앱에 어떤 의미인지 설명합니다."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ko
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 라이브 마이그레이션 규칙

> 이 버전에서는 실행 중인 컨테이너의 메모리를 저장하지도, 되돌려 놓지도 않습니다. 모든 앱은 디스크에서 시작됩니다.

| 명령 | 효과 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo push <repo> --to <machine> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo up <repo> --skip-checkpoint` | 이 버전에서는 효과가 없습니다. 앱은 항상 디스크에서 시작됩니다. |
| `renet hub start --checkpoint`와 레이블 `rediacc.hub.checkpoint` | 이 버전에서는 효과가 없습니다. 유휴 컨테이너는 제거되고 워크스페이스는 남습니다. |
| 레이블 `rediacc.checkpoint=true` | 이 버전에서는 효과가 없습니다. 아무것도 저장하지 않으며 컨테이너에 추가 권한을 주지 않습니다. 앱을 시작할 때 이를 알려 줍니다. |

## 앱에 어떤 의미인가

- **중지하면 메모리는 사라집니다.** 컨테이너가 메모리에만 가지고 있는 것은 중지, 이동 또는 다른 머신에서의 시작 후에는 남지 않으며, 포크도 이를 받지 못합니다. 남아야 하는 것은 볼륨에 보관하세요.
- **연결도 끊깁니다.** 모든 지속 연결(데이터베이스 풀, 웹소켓, 큐)은 스스로 다시 연결해야 합니다. 그렇게 하는 라이브러리를 사용하세요.
- **실행 중인 앱의 복사본**에는 갑자기 전원이 끊긴 뒤처럼 그 순간 디스크에 있는 것이 담깁니다. 모든 것이 담긴 복사본이 필요하면 먼저 앱을 중지하세요.
- **권한.** `NET_ADMIN` 같은 capability가 자체적으로 필요한 서비스는 compose 파일의 `cap_add`에 지정합니다. 허용되는 항목은 [capability 레이블](/ko/docs/services-privileges#capability-labels)에 나와 있습니다.
- **재시작 정책**은 자동으로 관리됩니다. 건드리지 마세요.
- **주소.** 다른 서비스에는 Docker DNS 이름이 아니라 서비스 이름으로 연결하세요.

## 이전 버전이 저장한 메모리

앱에는 이전 버전이 저장한 메모리가 아직 남아 있을 수 있습니다. 다음 시작은 이를 사용하지 않습니다. 볼륨 안에 따로 치워 보관하고, 앱은 디스크에서 시작됩니다. 시작할 때 이를 삭제하는 명령을 알려 줍니다.

## 관련 문서

- [Rediacc의 규칙](/ko/docs/rules-of-rediacc)
- [백업 및 복원](/ko/docs/backup-restore)
- [리포지터리](/ko/docs/repositories)
- [라이브 마이그레이션 튜토리얼](/ko/docs/tutorial-live-migration)
