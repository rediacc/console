---
title: "라우팅 레이블"
description: "자동 rediacc 레이블, 사용자 정의 도메인, Traefik 레이블, 미들웨어로 컨테이너에 트래픽을 라우팅합니다."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: ko
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 라우팅 레이블

`docker-compose.yml`의 Docker 레이블은 프록시가 컨테이너로 라우팅하는 방법을 알려 줍니다. `rediacc.*` 레이블은 자동으로 주입되고, `traefik.*` 레이블은 사용자 정의 도메인, TLS, 미들웨어를 위해 직접 추가합니다. 라우팅 모델은 [네트워킹](/ko/docs/networking)을 참고하세요.

## 자동 레이블

`renet compose`가 이 레이블을 주입합니다. 직접 작성하지 않습니다.

| 레이블 | 의미 |
|---|---|
| `rediacc.service_name` | 서비스 ID |
| `rediacc.service_ip` | 할당된 서비스 주소 |
| `rediacc.network_id` | 리포지터리 환경의 식별자 |
| `rediacc.repo_name` | 리포지터리 이름 |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | 서비스가 수신하는 포트 |

이 레이블만 있는 컨테이너는 인터넷에서 들어오는 라우트를 받지 않습니다. 데이터베이스와 캐시 같은 내부 서비스는 이 상태로 두어야 합니다. 서비스에 자동 HTTPS 라우트를 부여하려면 HTTP 포트를 지정한 `rediacc.service_port` 레이블을 추가하세요.

## 레이블 하나로 사용자 정의 도메인

`rediacc.domain`은 Traefik 규칙을 쓰지 않고 도메인을 지정합니다. 점이 없는 값은 짧은 이름이며 머신의 기본 도메인이 뒤에 붙습니다. 점이 있는 값은 그대로 사용됩니다.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

머신 이름이 구성되어 있으면 서비스는 `cloud.example.com`과 `cloud.server-1.example.com` 두 라우트를 갖습니다.

## Traefik 레이블

`traefik.enable=true`는 프록시가 자동 라우트 대신 컨테이너 자체의 규칙을 사용하도록 알려 줍니다. 구문은 표준 [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/)입니다.

| 레이블 | 용도 |
|---|---|
| `traefik.http.routers.<name>.rule` | 라우팅 규칙. 보통 ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure`(IPv4의 HTTPS)와 `websecure-v6`(IPv6의 HTTPS) |
| `traefik.http.routers.<name>.tls.certresolver` | 자동 인증서를 위한 `letsencrypt` |
| `traefik.http.services.<name>.loadbalancer.server.port` | 컨테이너 안에서 애플리케이션이 수신하는 포트 |

`<name>`은 임의의 식별자이며 라우트 하나의 레이블 전체에서 일관되어야 합니다.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

공개 HTTPS 라우트는 먼저 머신 인프라가 구성되어 있어야 합니다. [TLS 인증서](/ko/docs/networking-tls)와 [DNS와 포트](/ko/docs/networking-dns-ports)를 참고하세요.

## 미들웨어

미들웨어는 요청과 응답을 바꿉니다. 레이블로 선언하고 라우터에 연결합니다.

HSTS 켜기:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

큰 업로드 허용(여기서는 512MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

여러 미들웨어는 쉼표로 연결합니다. `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. 나머지는 [Traefik 미들웨어 레퍼런스](https://doc.traefik.io/traefik/middlewares/overview/)에 있습니다.

## 관련 문서

- [네트워킹](/ko/docs/networking)
- [TLS 인증서](/ko/docs/networking-tls)
- [DNS와 포트](/ko/docs/networking-dns-ports)
