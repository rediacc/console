---
title: "DNS와 포트"
description: "머신의 DNS 레코드를 만들고, 메일, 데이터베이스 등 HTTP가 아닌 서비스를 위해 TCP와 UDP 포트를 포워딩합니다."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: ko
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS와 포트

HTTP와 HTTPS 트래픽은 호스트 이름으로 라우팅되므로 DNS가 머신을 가리켜야 합니다. 다른 프로토콜은 머신별로 등록하는 TCP 또는 UDP 진입점을 사용합니다. 이 페이지는 둘 다 다룹니다.

## DNS 레코드

`--cf-dns-token`이 구성되어 있으면 `rdc machine infra push`가 Cloudflare에 머신 레코드를 만들고, `rdc repo up`이 리포지터리별 와일드카드를 만듭니다. IP가 바뀌면 기존 레코드가 갱신됩니다.

| 레코드 | 생성 주체 | 담당 |
|---|---|---|
| `server-1.example.com`과 `*.server-1.example.com` | `rdc machine infra push` | 사용자 정의 도메인 라우트 |
| `*.marketing.server-1.example.com` | `rdc repo up` | 리포지터리 하나의 자동 라우트 |

`rediacc.domain=erp` 같은 레이블에 필요한 기본 도메인 와일드카드 `*.example.com`은 항상 직접 만듭니다.

Cloudflare를 쓰지 않으면 같은 레코드를 A(IPv4)와 AAAA(IPv6)로 직접 만드세요. 각 머신은 자기 IP를 가리키는 자체 레코드를 가집니다.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP와 UDP 포트 포워딩

1. 포트를 등록한 뒤 푸시합니다.

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   각 포트는 `tcp-<port>` 또는 `udp-<port>`라는 이름의 진입점이 됩니다. 목록을 바꿀 때마다 다시 푸시하세요.

2. `traefik.tcp.*` 또는 `traefik.udp.*` 레이블을 추가합니다.

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)``는 SNI를 보내지 않는 프로토콜을 위해 모든 호스트 이름과 일치합니다. `tls.passthrough=true`는 원시 TLS 연결을 복호화하지 않고 그대로 전달합니다.

데이터베이스를 인터넷에 노출하는 것은 위험합니다. 내부에 두고 애플리케이션을 통해 연결하는 편이 좋습니다.

## 사전 구성된 포트

이 진입점은 `--tcp-ports` 없이도 존재합니다. IPv4 진입점에는 `--public-ipv4`가, IPv6 진입점에는 `--public-ipv6`가 필요합니다.

| 포트 | 용도 |
|---|---|
| 80, 443 | HTTP(HTTPS로 리다이렉트)와 HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | 자동 할당을 위한 동적 범위 |

## 관련 문서

- [네트워킹](/en/docs/networking)
- [라우팅 레이블](/en/docs/networking-labels)
- [TLS 인증서](/en/docs/networking-tls)
