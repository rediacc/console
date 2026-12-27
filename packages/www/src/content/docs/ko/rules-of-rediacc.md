---
title: "Rediacc의 규칙"
description: "애플리케이션이 Rediacc 리포지터리에서 실행되기 위해 따라야 하는 규칙: Rediaccfile, compose, 배포, 흔한 실수."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: ko
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc의 규칙

모든 리포지터리는 자체 Docker 데몬, 암호화된 볼륨, 전용 주소 범위를 가진 격리된 환경에서 실행됩니다. 이 페이지의 규칙을 따르는 애플리케이션은 그곳에서 그대로 동작합니다. 네트워킹, 스토리지, 라이브 마이그레이션, 보안은 각각 자체 페이지가 있습니다.

## Rediaccfile

- 모든 리포지터리에는 수명 주기 함수가 있는 bash 스크립트 `Rediaccfile`이 필요합니다.
- `up()`은 서비스를 시작하고 `down()`은 멈춥니다. `info()`는 선택 사항이며 상태를 보고합니다.
- 파일은 source되므로 환경 변수뿐 아니라 셸 변수도 쓸 수 있습니다.

| 변수 | 설명 |
|----------|-------------|
| `REDIACC_WORKING_DIR` | 마운트된 리포지터리의 루트 |
| `REDIACC_NETWORK_ID` | 리포지터리의 격리된 환경 식별자 |
| `REDIACC_REPOSITORY` | 리포지터리 GUID |
| `{SVCNAME}_IP` | 서비스의 주소. 서비스 이름은 대문자 |

최소 예시:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **`docker compose`가 아니라 `renet compose`를 사용하세요.** 머신의 Rediacc 에이전트 명령이며, 네트워크 격리, 호스트 네트워킹, 서비스별 주소, 서비스 레이블을 적용합니다.
- **`network_mode`를 설정하지 마세요.** 모든 서비스에 호스트 네트워킹이 강제됩니다.
- `rediacc.service_ip`처럼 **`renet compose`가 주입하는 레이블은 설정하지 마세요.** 직접 설정하는 레이블은 [라우팅 레이블](/ko/docs/networking-labels)에 정리되어 있습니다.
- **`ports:` 매핑은 무시됩니다.** HTTP 라우트에는 `rediacc.service_port`를 추가하고(없는 서비스는 라우트를 받지 못함), 다른 포트를 포워딩하려면 `rediacc.tcp_ports`나 `rediacc.udp_ports`를 추가하세요.
- **평범한 `docker run`으로 서비스를 시작하지 마세요.** 그런 컨테이너는 머신이 다시 시작되거나 리포지터리가 중지되면 Docker 볼륨 밖에 기록한 모든 내용과 함께 제거됩니다. `up()`이 시작하는 Compose 서비스는 다음 시작 때 다시 생성됩니다.
- **재시작 정책은 안전합니다.** 자동으로 관리되며 중지된 컨테이너는 복구됩니다.
- **위험한 설정은 거부됩니다.** `privileged: true`, `pid: host`, `ipc: host`, 시스템 경로에 대한 호스트 바인드 마운트는 compose와 Docker API 모두에서 실패합니다.

모든 컨테이너 안에서 `SERVICE_IP`는 자신의 주소를, `REDIACC_NETWORK_ID`는 리포지터리 환경의 식별자를 담고 있습니다.

## 배포

| 명령 | 효과 |
|---------|--------|
| `rdc repo up` | 필요하면 볼륨을 마운트한 뒤 `up()`을 실행 |
| `rdc repo down` | `down()`을 실행. `--unmount`는 앱의 Docker도 멈추고 볼륨을 잠금 |
| `rdc repo fork` | 자체 GUID와 환경을 가진 격리된 사본을 생성. 바뀌지 않은 데이터를 원본과 공유하므로 크기와 관계없이 몇 초 만에 준비됨 |
| `rdc repo promote <fork>` | 원본의 데이터를 포크의 데이터로 교체하고 원본의 ID는 유지. 이전 데이터는 백업 포크로 남으며 그것에 `promote`하면 되돌림 |

배포 뒤에 `repo up`과 `repo fork --up`은 `rediacc.service_port` 레이블이 붙은 모든 서비스의 URL 패턴을 출력합니다. 라우트는 몇 초 뒤에 활성화됩니다. 개발 환경의 "Proxy is not running" 경고는 참고용입니다.

테스트를 마친 포크를 승격하는 것이 안전한 업그레이드 경로입니다. 포크하고, 포크를 업그레이드하고, 검증한 뒤, 승격합니다.

## 흔한 실수

| 실수 | 대신 |
|---------|---------|
| Rediaccfile의 `docker compose` | `renet compose` |
| `privileged: true` | 필요 없음. 서비스는 [레이블 또는 `cap_add`](/ko/docs/services-privileges#capability-labels)로 개별 capability를 요청함 |
| 저장된 구성의 원시 IP | 서비스 이름. 모든 포크에서 올바르게 해석됨 |
| 실패하는 명령을 우회하려고 `rdc term connect -c` 사용 | `rdc feedback report`로 실패를 보고 |
| 레거시 삭제 후의 잔여물 | `rdc machine prune <machine>` |

## 관련 문서

- 주소, 라우트, 스토리지는 [네트워킹 규칙](/ko/docs/rules-of-rediacc-networking)
- 체크포인트와 복원은 [라이브 마이그레이션 규칙](/ko/docs/rules-of-rediacc-criu)
- 암호화, 샌드박스, 호스트 정책은 [보안 규칙](/ko/docs/rules-of-rediacc-security)
- [서비스](/ko/docs/services)
- [마이그레이션 가이드](/ko/docs/migration)
