---
title: "공개 트래픽 설정"
description: "머신의 기본 도메인, 공인 주소, TLS 연락처를 설정한 뒤 프록시 구성을 푸시합니다."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: ko
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 공개 트래픽 설정

인터넷에 리포지터리를 서비스하는 머신에는 기본 도메인, 공인 주소, TLS 연락처가 필요합니다. 이 인프라 설정은 구성에 저장되며, 푸시 한 번으로 리포지터리 서비스로 트래픽을 보내는 리버스 프록시가 배포됩니다.

## 머신 구성

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| 옵션 | 범위 | 설명 |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | 머신 | 공인 IPv4 주소 |
| `--public-ipv6 <ip>` | 머신 | 공인 IPv6 주소 |
| `--base-domain <domain>` | 머신 | 애플리케이션의 기본 도메인 |
| `--cert-email <email>` | 구성 | 인증서를 위해 Let's Encrypt에 전달되는 주소. 만료 알림은 보내지 않습니다 |
| `--cf-dns-token <token>` | 구성 | 인증서 챌린지용 Cloudflare DNS API 토큰 |
| `--tcp-ports <ports>` | 머신 | 포워딩할 추가 TCP 포트, 쉼표로 구분(`25,143,993`) |
| `--udp-ports <ports>` | 머신 | 포워딩할 추가 UDP 포트(`53`) |

머신 범위 옵션은 머신 하나에 적용됩니다. 구성 범위 옵션(`--cert-email`, `--cf-dns-token`)은 한 번 설정하면 구성 안의 모든 머신이 공유합니다. 프록시 진입점은 구성된 주소 체계에만 만들어집니다.

결과를 확인합니다.

```bash
rdc machine infra show server-1
```

## 구성 푸시

```bash
rdc machine infra push server-1
```

푸시는 맞는 버전의 Rediacc 에이전트를 배포하고, 리버스 프록시와 그 서비스를 구성하며, DNS 토큰이 설정되어 있으면 머신의 Cloudflare DNS 레코드(`server-1.example.com`과 `*.server-1.example.com`)를 만듭니다. 없는 레코드는 만들고, 바뀐 주소는 갱신하고, 올바른 레코드는 그대로 둡니다. 토큰이 없으면 경고와 함께 DNS 단계를 건너뜁니다.

리포지터리별 와일드카드 레코드는 `rdc repo up`이 만듭니다.

## 결과 확인

1. `rdc machine infra show server-1`을 실행해 저장된 설정을 확인합니다.
2. `rediacc.service_port` 레이블이 있는 서비스를 가진 리포지터리를 배포합니다.
3. 배포가 끝날 때 `rdc repo up`이 출력하는 URL을 엽니다.

새 라우트는 배포 후 몇 초 뒤에 활성화됩니다.

## 머신 간 인증서 공유

인증서는 구성에 캐시됩니다. `rdc machine infra tls push <machine>`은 캐시를 머신에 복사하고, `tls pull`은 머신에서 내려받고, `tls status`는 캐시된 목록을 보여 줍니다. 인증서 흐름은 [네트워킹](/ko/docs/networking)을 참고하세요.

## 관련 문서

- 레이블, 라우팅, DNS 레코드는 [네트워킹](/ko/docs/networking)
- 기본 설정은 [머신 설정](/ko/docs/setup)
- 인프라를 자동으로 구성할 수 있는 [클라우드 프로비저닝](/ko/docs/setup-cloud-provisioning)
