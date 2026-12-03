---
title: "라이브 마이그레이션 규칙"
description: "체크포인트와 복원을 위해 컨테이너에 레이블을 달고, 복원 후에도 살아남는 애플리케이션을 작성합니다."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ko
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 라이브 마이그레이션 규칙

체크포인트와 복원(CRIU)은 실행 중인 컨테이너의 메모리 상태를 저장해서, 같은 머신이든 다른 머신이든 멈춘 지점부터 계속 실행되게 합니다. 컨테이너별 옵트인이며, 애플리케이션은 복원이 일으키는 연결 재설정을 견뎌야 합니다.

## 레이블로 옵트인

프로세스 상태를 유지해야 하는 컨테이너마다 `rediacc.checkpoint=true`를 추가하세요. 데이터베이스나 캐시처럼 레이블이 없는 컨테이너는 새로 시작하고, 자체 메커니즘(write-ahead 로그나 append-only 파일)으로 복구합니다. CRIU는 `rdc machine setup`이 설치합니다.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU 권한(capability)을 직접 설정하지 마세요. `renet compose`가 레이블이 붙은 컨테이너에 필요한 최소한을 추가합니다. 소수의 추가 capability, AppArmor 제한 없음, 호스트 사용자 네임스페이스입니다. 레이블이 없는 컨테이너는 더 엄격한 기본 태세를 유지합니다. Docker의 기본 seccomp 프로파일은 그대로 유지됩니다.

## 체크포인트 흐름

| 명령 | 효과 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 중지하기 전에 프로세스 상태를 저장합니다. 다음 `repo up`이 복원합니다. 같은 머신에서 쓰는 주된 흐름입니다. |
| `rdc repo push <repo> --to <machine> --checkpoint` | 레이블이 붙은 컨테이너의 메모리와 디스크 상태를 캡처하고 볼륨을 전송합니다. 대상에서 복원합니다. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 실행 중인 부모의 상태를 포크로 복제합니다. 부모가 계속 실행되는 동안 포크의 `repo up`이 이를 복원합니다. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 프로세스 상태와 함께 리포지토리를 옮깁니다. |
| `rdc repo up <repo> --skip-checkpoint` | 저장된 상태를 무시하고 새로 시작합니다. |

`repo up`은 체크포인트 데이터가 있으면 자동으로 복원합니다. 복원은 compose의 `depends_on`을 따릅니다. 데이터베이스가 먼저 시작되어 정상 상태가 된 뒤, 레이블이 붙은 애플리케이션 컨테이너가 복원됩니다.

부모의 루프백 주소를 쥐고 있는 복원된 프로세스는 포크 자신의 주소로 리다이렉트되므로, 부모의 데이터가 아니라 포크의 데이터를 사용합니다.

## 복원 후에도 살아남는 애플리케이션 작성

- **복원 후에는 TCP 연결이 낡은 상태입니다.** 맺어진 연결을 보존하는 지원 흐름은 없으므로, 모든 지속 연결(데이터베이스 풀, 웹소켓, 큐)은 `ECONNRESET`을 처리하고 다시 연결해야 합니다.
- 자동으로 재연결하는 커넥션 풀 라이브러리를 사용하세요.
- 라이브러리 내부에서 발생하는 낡은 소켓 오류에 대비한 안전망을 추가하세요. 예를 들어 Node.js의 `uncaughtException` 핸들러입니다.
- 재시작 정책은 건드리지 마세요. 자동으로 관리됩니다.
- 다른 서비스에는 Docker DNS 이름이 아니라 서비스 이름으로 연결하세요.

[하트비트 템플릿](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)이 참조 구현입니다.

## 관련 문서

- [Rediacc의 규칙](/en/docs/rules-of-rediacc)
- [백업 및 복원](/en/docs/backup-restore)
- [리포지토리](/en/docs/repositories)
- [라이브 마이그레이션 튜토리얼](/en/docs/tutorial-live-migration)
