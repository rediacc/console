---
title: "네트워킹 규칙"
description: "Rediacc 리포지터리 안의 서비스 주소, 서비스 이름, 라우트, 포트 포워딩, 스토리지."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: ko
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 네트워킹 규칙

각 리포지터리는 자체 Docker 데몬과 자체 비공개 주소 범위를 가지며, 서비스마다 그 범위에서 주소 하나를 받습니다. 이 규칙들은 서비스가 서로를 찾는 방식, 외부에서 트래픽이 서비스에 닿는 방식, 서비스의 데이터가 있는 위치를 설명합니다.

## 주소와 격리

- **서비스당 주소 하나.** 서비스는 `0.0.0.0`이나 `localhost`에 바인드하며, 그래도 각 서비스는 자신의 주소에 자리 잡습니다. `${SERVICE_IP}`에 바인드해도 동작하지만 필수는 아닙니다.
- **상태 점검**에는 `localhost`나 `${SERVICE_IP}`를 쓸 수 있습니다.
- **리포지터리 사이에 포트 충돌은 일어날 수 없습니다.**
- **리포지터리끼리는 서로 접근할 수 없습니다.** 리포지터리 자신의 범위 밖 주소로 가는 연결은 차단됩니다. 포크도 처리됩니다. 부모의 주소로 향하는 포크의 연결은 포크 자신의 서비스에 닿으므로, 포크는 부모가 아니라 자신의 데이터 복사본을 읽습니다.
- **일반 `docker run`에는 네트워크가 없습니다.** 리포지터리 데몬은 브리지 네트워킹을 끄므로, 직접 시작한 컨테이너는 네트워크에 접근할 수 없습니다. `renet compose`를 사용하거나, 일회성 컨테이너에는 `--network host`를 주세요.

## 서비스 이름

서비스는 `db`나 `redis` 같은 compose 서비스 이름으로 서로 연결합니다. 각 이름은 리포지터리 안에서 올바른 주소로 해석됩니다. 호스트 네트워킹에서는 Docker 자체의 DNS 이름이 동작하지 않습니다.

`${DB_IP}`나 원시 주소를 파일이나 데이터베이스에 저장하지 마세요. 포크는 부모의 주소를 리다이렉트하지만 한 세대까지만입니다. 포크의 포크는 어디로도 이어지지 않는 주소를 여전히 갖고 있습니다. 이름은 항상 올바르게 해석됩니다.

## 라우트

compose 서비스 이름이 라우트 URL의 첫 부분입니다.

| 리포지터리 | URL |
|------------|-----|
| 원본 | `https://{service}.{repo}.{machine}.{baseDomain}` |
| 포크 | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Cloudflare 토큰이 있으면 포크는 부모의 와일드카드 인증서를 사용하므로 새 인증서가 필요 없습니다. 토큰이 없으면 포크의 주소마다 [자체 인증서](/ko/docs/networking-tls)를 받습니다. 사용자 정의 도메인은 Traefik 레이블을 사용하며 원본 리포지터리에 속하므로 포크에 적합하지 않습니다. 도메인과 TLS 설정은 [공개 트래픽 설정](/ko/docs/setup-infrastructure)에 있습니다.

HTTP가 아닌 포트는 레이블로 포워딩합니다.

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## 스토리지

- 이미지, 이름 있는 볼륨, 컨테이너 레이어를 포함해 Docker가 저장하는 모든 것은 암호화된 리포지터리 안에 있습니다. 리포지터리와 함께 백업되고 포크됩니다.
- 명확성을 위해 `${REDIACC_WORKING_DIR}` 아래의 바인드 마운트를 권장합니다. 이름 있는 볼륨도 안전합니다.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- 스냅샷은 바인드 마운트된 데이터를 포함해 리포지터리 전체를 담습니다.
- 데이터스토어는 고정 크기 풀입니다. `rdc machine status <machine> --system`은 여유 공간을 보여 줍니다. 늘리려면 [데이터스토어 늘리기](/ko/docs/setup-datastore#grow-a-datastore)를 참고하세요.

## 관련 문서

- [Rediacc의 규칙](/ko/docs/rules-of-rediacc)
- [네트워킹](/ko/docs/networking)
- [서비스](/ko/docs/services)
