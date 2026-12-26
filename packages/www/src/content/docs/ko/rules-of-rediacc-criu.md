---
title: "라이브 마이그레이션 규칙"
description: "이 버전에서 rdc가 --checkpoint와 --skip-checkpoint를 어떻게 처리하는지, 그리고 이 옵션에 지금까지 무엇이 필요했는지 설명합니다."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ko
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 라이브 마이그레이션 규칙

> `--checkpoint`는 이 버전에서 허용되지 않습니다. 앱은 디스크에서 시작됩니다. 이 페이지에서는 이후 버전에서 다시 제공될 수 있는 내용을 설명합니다.

| 명령 | 효과 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo push <repo> --to <machine> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 이 버전에서는 거부됩니다. 앱은 디스크에서 시작됩니다. |
| `rdc repo up <repo> --skip-checkpoint` | 이 버전에서는 효과가 없습니다. 앱은 항상 디스크에서 시작됩니다. |

## 이후 버전에서

이 옵션은 이후 버전에서 다시 제공될 수 있습니다. 지금까지 이 옵션에 필요했던 것은 다음과 같습니다.

체크포인트와 복원(CRIU)은 실행 중인 컨테이너의 메모리 상태를 저장해서, 같은 머신이든 다른 머신이든 멈춘 지점부터 계속 실행되게 합니다. 컨테이너별 옵트인이며, 애플리케이션은 복원이 일으키는 연결 재설정을 견뎌야 합니다.

### 레이블로 옵트인

프로세스 상태를 유지해야 하는 컨테이너마다 `rediacc.checkpoint=true`를 추가하세요. 데이터베이스나 캐시처럼 레이블이 없는 컨테이너는 새로 시작하고, 자체 메커니즘(write-ahead 로그나 append-only 파일)으로 복구합니다. CRIU는 `rdc machine setup`이 설치합니다.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU 권한(capability)을 직접 설정하지 마세요. `renet compose`가 레이블이 붙은 컨테이너에 필요한 최소한을 추가합니다. 소수의 추가 capability, AppArmor 제한 없음, 호스트 사용자 네임스페이스입니다. 레이블이 없는 컨테이너는 더 엄격한 기본 태세를 유지합니다. Docker의 기본 seccomp 프로파일은 그대로 유지됩니다.

### 체크포인트 흐름

`repo up`은 체크포인트 데이터가 있으면 자동으로 복원합니다. 메모리 이미지는 생성한 이후 디스크에서 아무것도 실행되지 않은 경우에만 복원됩니다. 그렇지 않으면 앱은 디스크에서 시작되며, rdc가 이를 알려 줍니다. 복원은 compose의 `depends_on`을 따릅니다. 데이터베이스가 먼저 시작되어 정상 상태가 된 뒤, 레이블이 붙은 애플리케이션 컨테이너가 복원됩니다.

부모의 주소를 쥐고 있는 복원된 프로세스는 대신 포크 자신의 서비스에 연결되므로, 부모의 데이터가 아니라 포크의 데이터를 사용합니다.

### 복원 후에도 살아남는 애플리케이션 작성

- **복원 후에는 TCP 연결이 낡은 상태입니다.** 맺어진 연결을 보존하는 지원 흐름은 없으므로, 모든 지속 연결(데이터베이스 풀, 웹소켓, 큐)은 `ECONNRESET`을 처리하고 다시 연결해야 합니다.
- 자동으로 재연결하는 커넥션 풀 라이브러리를 사용하세요.
- 라이브러리 내부에서 발생하는 낡은 소켓 오류에 대비한 안전망을 추가하세요. 예를 들어 Node.js의 `uncaughtException` 핸들러입니다.
- 재시작 정책은 건드리지 마세요. 자동으로 관리됩니다.
- 다른 서비스에는 Docker DNS 이름이 아니라 서비스 이름으로 연결하세요.

[하트비트 템플릿](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)이 참조 구현입니다.

### 체크포인트와 복원 한도

체크포인트에는 다음과 같은 제약이 있습니다.

- **커널.** 두 머신 모두 Linux 6.1 이상.
- **호스트 네트워킹.** 사용자 정의 네트워크 구성의 컨테이너는 체크포인트할 수 없습니다.
- **메모리.** 체크포인트의 크기는 프로세스의 상주 메모리만큼입니다. 4GB를 캐시하는 프로세스는 4GB 체크포인트를 만듭니다.
- **같은 머신의 라이브 포크.** `rdc repo fork <name> --tag <tag> --checkpoint` 다음에 `rdc repo up`을 실행하면 부모가 실행 중인 동안에도 동작합니다. 복원된 프로세스는 부모의 주소에서 포크 자신의 주소로 리다이렉트되며, 복원된 TCP 연결을 처음 재사용하면 여전히 실패합니다.

## 관련 문서

- [Rediacc의 규칙](/en/docs/rules-of-rediacc)
- [백업 및 복원](/en/docs/backup-restore)
- [리포지터리](/en/docs/repositories)
- [라이브 마이그레이션 튜토리얼](/en/docs/tutorial-live-migration)
