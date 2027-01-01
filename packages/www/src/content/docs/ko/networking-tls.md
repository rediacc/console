---
title: "TLS 인증서"
description: "자동 Let's Encrypt 인증서, 와일드카드 적용 범위, 리포지터리로 인증서 내보내기, 클라이언트 캐시 동기화."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: ko
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS 인증서

인증서는 Let's Encrypt에서 자동으로 발급됩니다. Cloudflare 토큰이 있으면 DNS-01 챌린지로 발급되는 와일드카드 인증서입니다. 토큰이 없으면 주소마다 자체 인증서를 받습니다. 자격 증명은 구성마다 한 번 설정하며 모든 머신이 공유합니다. 갱신은 만료 약 30일 전에 머신에서 이루어지며 따로 할 일이 없습니다.

## 발급 구성

1. 보호할 도메인에 `Zone:Zone:Read` 및 `Zone:DNS:Edit` 권한이 있는 Cloudflare API 토큰을 만듭니다.
2. 토큰을 저장하고 구성을 푸시합니다.

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

토큰이 없어도 머신을 가리키는 모든 주소에서 HTTPS가 동작합니다. 단, Let's Encrypt가 그 머신의 443 포트에 접속할 수 있어야 합니다. 와일드카드 인증서는 발급할 수 없으므로 새 주소마다 자체 인증서를 요청하고, 포크는 웹 서비스마다 하나씩 요청합니다. Let's Encrypt는 [도메인당 주당 50개](/ko/docs/limits-networking#https-routes-and-certificates)까지 허용합니다.

## 라우트별로 받는 것

토큰이 있는 경우:

- **자동 라우트**는 리포지터리별 와일드카드 `*.marketing.server-1.example.com`을 사용하며, 첫 `rdc repo up`에서 요청됩니다.
- **포크**는 부모의 와일드카드를 재사용하며 새 요청을 일으키지 않습니다.
- **사용자 정의 도메인 라우트**(`rediacc.domain`)는 기본 도메인의 와일드카드 `*.example.com`을 사용합니다. 머신 아래의 두 번째 주소는 `*.server-1.example.com`을 사용합니다.
- **`tls.certresolver=letsencrypt`가 있는 라우트**는 라우트의 호스트 이름에서 와일드카드 이름이 추가됩니다. 기본 도메인에 속하지 않는 호스트 이름은 그 이름만을 위한 인증서를 받습니다.

## 컨테이너 안에서 인증서 사용

메일 서버처럼 인증서 파일을 직접 읽는 서비스는 라우팅되는 컨테이너에 `rediacc.cert_export=true` 레이블을 달아 옵트인합니다. 그러면 머신이 그 리포지터리의 Traefik 규칙에 나온 호스트의 인증서를 리포지터리 마운트에 기록합니다.

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

리포지터리 자신의 호스트만 내보내므로 다른 리포지터리의 인증서를 받는 리포지터리는 없습니다. 파일은 몇 분마다, 그리고 라우트가 바뀔 때마다 갱신됩니다. compose 파일에서 디렉터리를 읽기 전용으로 마운트하세요. `mail/` 같은 하위 디렉터리의 compose 파일은 부모를 통해 접근합니다.

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

`data/tls/<domain>/`이 계속 비어 있다면 세 가지를 확인하세요.

1. 라우팅되는 컨테이너에 `rediacc.cert_export=true`가 있습니다.
2. 도메인이 해당 컨테이너의 Traefik `Host` 또는 `HostSNI` 규칙 중 하나에 나타나며 발급된 인증서가 있습니다.
3. 내보내기가 설치되어 있습니다. `rdc machine infra push <machine>`은 프록시와 함께 내보내기를 설치합니다. 확실하지 않으면 다시 실행하세요.

## 클라이언트 측 인증서 캐시

CLI는 발급된 인증서의 압축 사본을 기본 도메인을 키로 구성에 보관합니다. 덕분에 여러 머신이 인증서를 공유할 수 있고 오프라인 목록으로도 쓰입니다.

| 작업 | 명령 |
|---|---|
| 머신에서 풀 | `rdc machine infra tls pull <machine>` |
| 머신으로 푸시 | `rdc machine infra tls push <machine>` |
| 상태 확인 중 풀 | `rdc machine status <machine> --sync-certs` |
| 캐시 보기 | `rdc machine infra tls status` |
| 오래된 항목 제거 | `rdc config prune --certs-only` |

`rdc repo up`은 기본 도메인의 캐시 사본이 6시간보다 오래되면 자동으로 풀합니다. `rdc machine infra push`는 캐시를 머신으로 보내며, 만료가 더 늦은 인증서가 우선합니다. 풀할 때마다 오래된 자동 라우트 항목과 7일보다 오래 전에 만료된 인증서가 정리됩니다.

## 관련 문서

- [네트워킹](/ko/docs/networking)
- [라우팅 레이블](/ko/docs/networking-labels)
- [DNS와 포트](/ko/docs/networking-dns-ports)
- [머신 설정](/ko/docs/setup#infrastructure-configuration)
