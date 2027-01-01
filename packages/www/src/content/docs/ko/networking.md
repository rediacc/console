---
title: "네트워킹"
description: "격리된 리포지터리 안의 서비스가 외부에서 접근 가능해지는 방식: 커널 네트워크 격리, 리버스 프록시, 자동 라우트, 실제 배포 예."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: ko
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 네트워킹

모든 리포지터리는 자체 사설 주소 범위를 가진 격리된 Docker 데몬에서 실행됩니다. 머신의 리버스 프록시는 레이블에서 실행 중인 컨테이너를 찾아 TLS와 TCP/UDP 포워딩을 포함해 인터넷 트래픽을 그곳으로 라우팅합니다. 이 페이지는 모델과 전체 배포를 다룹니다. 세부 사항은 하위 페이지에 있습니다.

서비스가 주소를 받는 방식과 `.rediacc.json` 슬롯 체계는 [서비스](/ko/docs/services-networking)를 참고하세요.

## 네트워크 격리

격리는 자동이며 Linux 커널 6.1 이상이 필요합니다.

- 서비스는 평소처럼 `0.0.0.0`이나 `127.0.0.1`에 바인드합니다. 각 서비스는 그래도 자신에게 할당된 주소에 놓입니다.
- 리포지터리는 다른 리포지터리의 서비스에 닿을 수 없습니다. 포크도 같은 방식으로 처리됩니다. 포크가 부모의 주소로 연결하면 포크 자신의 서비스에 닿으므로 포크는 부모를 건드리지 않습니다([한도](/ko/docs/limits) 참고).

## 라우팅이 동작하는 방식

각 머신의 Traefik 리버스 프록시는 모든 리포지터리에서 실행 중인 컨테이너를 몇 초 안에 찾아 레이블을 읽고 결과를 적용합니다. HTTP/HTTPS 라우팅, TLS 종료, TCP/UDP 포워딩입니다.

`rediacc.service_port` 레이블이 있고 `renet compose`로 시작한 컨테이너는 수동 프록시 구성 없이 라우팅할 수 있게 됩니다. 머신에서 Rediacc 에이전트를 업데이트해도 트래픽은 끊기지 않습니다. 프록시는 마지막으로 알려진 구성으로 계속 서비스하고 애플리케이션 컨테이너는 건드리지 않습니다.

두 가지 레이블 계층이 라우팅을 제어합니다.

- **`rediacc.*` 레이블**은 자동으로 주입됩니다. `rediacc.service_port`도 설정한 서비스는 자동 라우트 `{service}.{repo}.{machine}.{baseDomain}`을 받습니다. 포크는 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`을 받습니다. Cloudflare 토큰이 있으면 부모의 와일드카드 인증서를 사용합니다. 토큰이 없으면 주소마다 [자체 인증서](/ko/docs/networking-tls)를 받습니다.
- **`traefik.*` 레이블**은 사용자 정의 도메인, TLS, 진입점을 위해 compose 파일에 직접 작성합니다.

두 계층 모두 [라우팅 레이블](/ko/docs/networking-labels)을 참고하세요.

## 웹 애플리케이션 배포

TLS가 적용된 `app.example.com`에 앱을 배포합니다. 데이터베이스에는 Traefik 레이블이 없으며 내부에 머뭅니다.

1. 머신을 한 번 구성합니다([머신 설정](/ko/docs/setup#infrastructure-configuration)).

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. `app.example.com` A 레코드가 머신의 공인 IP를 가리키게 합니다([DNS와 포트](/ko/docs/networking-dns-ports)).
3. `docker-compose.yml`의 서비스에 레이블을 추가합니다.

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. `up()`이 `renet compose -- up -d`를 실행하는 Rediaccfile로 리포지터리를 시작합니다.

   ```bash
   rdc repo up my-app
   ```

몇 초 안에 라우트가 발견되고 인증서가 요청되며 `https://app.example.com`이 동작합니다.

## 문제 해결

머신의 Rediacc 에이전트는 프록시의 상태, 라우트, 라우트의 정상 여부를 보고합니다. 워크스테이션에서 실행합니다.

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| 문제 | 원인 | 해결 |
|---|---|---|
| 라우트에 서비스가 없음 | 컨테이너가 멈췄거나 레이블이 없음 | 리포지터리의 데몬에서 컨테이너와 레이블을 확인하세요 |
| 인증서가 발급되지 않음 | DNS가 머신을 가리키지 않거나 Cloudflare 토큰이 유효하지 않음 | DNS 해석과 토큰 권한을 확인하세요 |
| 502 Bad Gateway | 애플리케이션이 `loadbalancer.server.port`에서 수신하지 않음 | 포트를 애플리케이션에 맞추세요 |
| TCP 포트에 닿을 수 없음 | 포트가 등록되지 않음 | `rdc machine infra set <machine> --tcp-ports ...`를 실행한 뒤 `rdc machine infra push`를 실행하세요 |
| 릴레이(STUN/TURN)에 닿을 수 없음 | 시작할 때 주소가 캐시됨 | DNS나 IP가 바뀐 뒤에는 서비스를 다시 만드세요 |

## 관련 문서

- [라우팅 레이블](/ko/docs/networking-labels)
- [TLS 인증서](/ko/docs/networking-tls)
- [DNS와 포트](/ko/docs/networking-dns-ports)
- [서비스](/ko/docs/services)
- [머신 설정](/ko/docs/setup)
