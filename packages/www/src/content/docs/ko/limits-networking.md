---
title: 포트, 라우트, 인증서
description: Rediacc가 여는 포트, 포트를 더 여는 방법, HTTPS 라우트와 인증서 한도.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: ko
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 포트, 라우트, 인증서

머신은 `rdc machine infra set <machine> --public-ipv4 <ip>`로 공인 IP를 설정하기 전까지 어떤 포트도 열지 않습니다. 설정하고 나면 고정된 소수의 포트만 열리고, 나머지는 요청하기 전까지 닫혀 있습니다.

## 기본으로 열리는 포트

| 포트 | 프로토콜 | 용도 |
|---|---|---|
| 80 | TCP | HTTP, Traefik이 처리 |
| 443 | TCP | HTTPS, Traefik이 처리 |
| 10000-10010 | TCP | Rediacc가 관리하는 TCP 포워딩 범위 |

80번과 443번 포트는 일반 TCP 포트와 다릅니다. 리버스 프록시가 모든 요청을 명시적인 라우팅 테이블과 대조합니다. 설정된 서비스가 없는 도메인으로 온 요청은 404를 받으며 애플리케이션 코드에는 도달하지 않습니다.

## 다른 포트 열기

데이터베이스, 캐시, 메시지 브로커, DNS, 메일 포트는 기본적으로 닫혀 있습니다. 서비스 하나의 포트를 노출하려면 compose 파일에 레이블을 추가합니다.

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

머신의 모든 서비스에 대해 포트를 열려면 다음과 같이 합니다.

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

데이터베이스나 캐시 포트는 외부에 노출하지 않는 것이 좋습니다. 웹 서비스는 자동 HTTPS 라우트를 사용하고, 스토리지 서비스는 내부에만 둡니다.

## HTTPS 라우트와 인증서

`rediacc.service_port` 레이블이 있는 서비스마다 HTTPS 라우트가 하나씩 자동으로 생깁니다. 라우트 수는 리포지터리의 서비스 61개 상한으로만 제한됩니다.

와일드카드 인증서는 첫 배포 때 리포지터리마다 Let's Encrypt에서 DNS-01 챌린지로 발급됩니다. Let's Encrypt는 등록된 도메인 하나당 주당 인증서 50개까지 허용합니다. 리포지터리마다 와일드카드 인증서가 하나씩 발급되므로, 한 도메인 아래에서 일주일 동안 리포지터리를 50개 이상 만들면 상한에 도달합니다. 포크는 부모의 인증서를 재사용하므로 할당량을 쓰지 않습니다.

## 관련 문서

- [네트워킹](/en/docs/networking)
- [한도 및 할당량](/en/docs/limits)
