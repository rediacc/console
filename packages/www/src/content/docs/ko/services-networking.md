---
title: "서비스 네트워킹"
description: "서비스가 루프백 IP를 받는 방식, 컨테이너가 이름으로 서로에게 닿는 방식, 재시작 정책의 동작."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: ko
sourceHash: "3e717c7f0501abc7"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 서비스 네트워킹

각 리포지토리는 `127.x.x.x` 범위에서 루프백 주소 64개로 이루어진 자체 서브넷을 받으며, 각 서비스는 그 안의 고유한 주소에 바인드합니다. 서로 다른 리포지토리의 서비스는 충돌 없이 같은 포트를 쓸 수 있습니다. 서비스가 리버스 프록시를 통해 노출되는 방식은 [네트워킹](/en/docs/networking)을 참고하세요.

## 서비스 맵

리포지토리 루트의 `.rediacc.json`은 각 서비스 이름을 **슬롯**에 매핑하며, 슬롯 하나는 서브넷의 주소 하나입니다.

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

이 파일을 직접 작성할 필요는 없습니다. `rdc repo up`은 Rediaccfile이 있는 모든 디렉터리에서 compose 파일(`docker-compose.yml`, `docker-compose.yaml`, `compose.yml`, `compose.yaml`)을 스캔하고, 새 서비스를 다음 빈 슬롯에 추가하고, 결과를 저장합니다.

서비스의 주소는 리포지토리 서브넷 안에서 `slot + 2`입니다. 처음 두 주소와 마지막 주소는 예약되어 있으므로 리포지토리 하나에는 최대 61개의 서비스(슬롯 0부터 60)가 들어갑니다. 네트워크 ID `2816`이면 기준은 `127.0.11.0`입니다.

| 서비스 | 슬롯 | 주소 |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

각 주소는 이름을 대문자로 하고 하이픈을 밑줄로 바꾼 `{SERVICE}_IP`로 Rediaccfile에 내보내집니다. `listmonk-app`은 `LISTMONK_APP_IP`가 됩니다.

## compose에서 서비스 사용

`renet compose`는 모든 서비스에 호스트 네트워킹을 설정합니다. `network_mode: host`를 직접 추가하지 마세요. 서비스는 `0.0.0.0`이나 `localhost`에 바인드해도 결국 자기 주소에 놓입니다. 다른 서비스에 연결하려면 올바른 주소로 해석되는 **서비스 이름**을 사용하세요. 포크에서도 마찬가지입니다.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

데이터베이스나 구성 파일에 저장되는 연결 문자열에 `${POSTGRES_IP}`를 넣지 마세요. 원시 IP가 박혀 포크 격리가 깨지고 검증에 실패합니다.

포크는 부모의 서브도메인 아래에 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` 라우트를 받습니다. 사용자 정의 도메인은 포크에서 건너뜁니다.

## 재시작 정책

`restart: always`, `unless-stopped`, `on-failure`는 compose에 그대로 두어도 안전합니다. Rediacc는 실행 중인 컨테이너에서 이를 `restart: no`로 바꾸므로, 체크포인트와 복원 중에 Docker 자체의 재시작이 오래된 상태에서 컨테이너를 재개하는 일이 없습니다. 원래 값은 `.rediacc.json`의 `services.<name>.restart_policy`에 저장되며, 머신 수준 워치독이 이를 따라 중지된 컨테이너를 재시작합니다.

- 워치독은 운영자가 방금 `docker stop`을 실행한 것과 부딪히지 않도록 중지 후 30초를 기다립니다.
- `on-failure`는 0이 아닌 종료 뒤에만 재시작합니다. 정상 중지(종료 코드 0)는 실패가 아니며 멈춘 채로 남습니다.
- 콜드 백업을 위해 일부러 멈춘 컨테이너는 정책과 관계없이 이후에 재시작됩니다.
- `docker inspect`는 항상 `no`를 보여 줍니다. `.rediacc.json`에 저장된 정책이 실제 의도입니다.
- 오래된 저장 정책은 `rdc repo up`을 다시 실행해 컨테이너를 다시 만들면 바로잡힙니다.

## 브리지 네트워킹은 꺼져 있음

리포지토리의 Docker 데몬에는 브리지 네트워크가 없습니다. 리포지토리 셸에서 평범한 `docker run <image>`는 시작되지만, 리포지토리 간 루프백 격리가 우회되는 것을 막기 위해 컨테이너에는 루프백 인터페이스만 있고 DNS와 외부 접근이 없습니다. 서비스에는 `renet compose`를 사용하세요. 즉석 디버깅에는 `--network host`를 주세요.

```bash
docker run --rm --network host -it ubuntu bash
```

## 관련 문서

- [서비스](/en/docs/services)
- [네트워킹](/en/docs/networking)
- [백업 및 복원](/en/docs/backup-restore)
