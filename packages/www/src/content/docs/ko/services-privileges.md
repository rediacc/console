---
title: "권한과 capability"
description: "Rediaccfile 함수가 할 수 있는 것, 운영자가 더 많은 권한을 부여하는 방법, 컨테이너가 요청할 수 있는 capability 레이블."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: ko
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 권한과 capability

`up()`과 `down()`은 root가 아니라 범용 사용자(`rediacc`)로, 읽고 쓸 수 있는 위치를 제한하는 샌드박스 안에서 실행됩니다. 환경은 함수를 위해 만들어집니다. [서비스](/ko/docs/services)에 나열된 변수, 리포지터리의 `REDIACC_SECRET_*` 값, 최소한의 `PATH`입니다. 어떤 경우에도 `sudo`는 사용할 수 없습니다. 커널에 샌드박스가 없는 머신은 `up()`과 `down()`을 제한 없이 실행하지 않고 거부합니다.

## 실패하는 것과 해결 방법

기본보다 더 많은 권한이 필요한 줄은 샌드박스의 오류와 함께 실패합니다. 저널과 CLI는 해당 Rediaccfile 줄을 부여 명령과 함께 출력합니다.

| Rediaccfile이 하는 일 | 나타나는 것 | 해결 |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | `sudo`를 빼세요. 그 단계는 root가 필요 없거나 권한 부여가 필요합니다 |
| 컨테이너가 소유한 디렉터리의 `chown` 또는 `rm -rf` | `Operation not permitted` | 그 단계를 root인 일회성 컨테이너에서 실행하세요: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| 마운트 안에 `.env`나 다른 파일을 기록 | 동작하며, 파일은 범용 사용자의 소유가 됨 | 없음 |
| 보호된 시스템 경로나 블록 디바이스를 읽음 | `Permission denied` | 운영자에게 경로 권한 부여를 요청하세요 |
| 파일 시크릿을 직접 읽음 | `Permission denied` | compose `secrets:`나 env 모드 시크릿을 사용하세요 |
| 디바이스 권한 부여 없이 `nvidia-smi` | 디바이스가 없음 | 디바이스를 부여하세요. [GPU](/ko/docs/gpu)를 참고하세요 |
| `sysctl -w` | `Permission denied` | 관리자로서 머신에서 한 번 설정하세요 |

## 더 많은 접근 권한 부여

접근 권한은 운영자만 리포지터리 밖에서 부여합니다.

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path`는 경로 하나를 추가하며, `:rw`를 주지 않으면 읽기 전용입니다. 머신은 다른 리포지터리, 데이터스토어, Rediacc 자체 구성에 닿는 경로를 거부합니다.
- `--root`는 권한을 낮추지 않고 함수를 root로 실행합니다. 콜드 백업은 이런 리포지터리를 거부합니다.
- 운영자가 에이전트를 시작하기 전에 `REDIACC_ALLOW_GRAND_REPO`를 설정하지 않았다면 에이전트는 `--root`를 부여할 수 없습니다.
- 포크는 권한 부여 없이 시작합니다.

## Rediaccfile이 필요로 하는 것 선언

주석 줄이 요구 사항을 알립니다. 요청일 뿐이며 아무것도 부여하지 않습니다.

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()`은 선언을 부여된 권한과 비교합니다. 부족한 것이 있으면 어떤 줄도 실행되기 전에 `up()`이 거부되고, 메시지가 정확한 부여 명령을 출력합니다. `down()`은 이를 검사하지 않으므로 편집된 주석이 운영자의 `repo down`을 막을 수 없습니다. `machine converge`는 이런 리포지터리를 `needs_lifecycle_grant`로 건너뜁니다.

## capability 레이블

컨테이너는 최소한의 Linux capability로 시작합니다. 서비스는 compose 레이블로 더 많은 것을 요청합니다.

| 레이블 | 부여하는 것 | 용도 |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU 체크포인트와 복원. `--checkpoint`는 이 버전에서 허용되지 않습니다. [라이브 마이그레이션 규칙](/ko/docs/rules-of-rediacc-criu)을 참고하세요 |
| `rediacc.wireguard=true` | `NET_ADMIN`과 `/dev/net/tun` | 컨테이너 안의 WireGuard 클라이언트 |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

모든 서비스는 호스트 네트워킹을 사용하므로, WireGuard 터널이 호스트의 라우팅을 바꾸지 않도록 컨테이너 안의 네트워크 네임스페이스로 한정하세요. `privileged: true`, `pid: host`, `ipc: host` 같은 옵션은 레이블과 상관없이 거부되며, 리포지터리의 Docker 데몬이 `403`으로 응답합니다.

## 관련 문서

- [서비스](/ko/docs/services)
- [GPU](/ko/docs/gpu)
- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
