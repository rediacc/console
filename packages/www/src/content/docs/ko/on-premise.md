---
title: "온프레미스 설치"
description: "운영자가 통제하는 머신에 Rediacc 계정 서버를 명령 하나로 설치하고 업데이트 상태를 유지합니다."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: ko
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# 온프레미스 설치

Rediacc는 고객이 통제하는 인프라에서 계정 서버, 웹 포털, CLI 배포를 실행할 수 있습니다. `rdc server install`은 SSH로 접근할 수 있는 머신에서 전체 작업을 처리합니다. 머신 점검, Rediacc 에이전트 설정, DNS, TLS, 키 생성, 라이선스, 시작, 소유자 계정입니다. 등록된 계정이 필요합니다(`rdc auth login`). 이후 서버는 요금제 한도 안에서 자체 라이선스를 관리합니다.

모든 값에는 플래그가 있습니다. 터미널에서는 빠진 값을 묻습니다. `--yes`를 쓰면 아무것도 묻지 않고 빠진 값은 거부됩니다. 각 단계가 기록되므로 다시 실행하면 이미 끝난 것은 건너뜁니다.

## 설치

머신이 이미 있어야 합니다. 데이터센터의 서버이거나 LAN의 기기입니다. 클라우드 VM은 먼저 `rdc machine provision`으로 만듭니다.

1. 구성된 머신에 설치하거나, 주소로 새 머신을 등록합니다.

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port`와 `--name`은 SSH 포트와 등록할 머신 이름을 정합니다.

2. 설치가 출력하는 DNS 레코드를 만듭니다. 서버 도메인과 백업 저장소 도메인(`--store-domain`)의 A와 AAAA 레코드를 나열하고 둘 다 해석될 때까지 기다립니다. 영역에는 어떤 레코드도 기록되지 않습니다. `--no-dns-wait`는 이를 출력하고 계속하며 LAN 이름에 알맞습니다.

3. `--tls`로 TLS 방법을 고릅니다.

   | 방법 | 필요한 것 |
   |---|---|
   | `letsencrypt` | 인터넷에서 접근 가능한 443번 포트. Let's Encrypt는 `--cert-email`의 주소를 받지만 만료 알림은 보내지 않습니다. |
   | `cloudflare` | DNS-01 챌린지를 위한 `--cf-token` |
   | `byo` | 두 도메인을 모두 다루는 PEM 인증서를 위한 `--tls-cert`와 `--tls-key`. `--tls-ca`는 상태 점검에 쓰는 CA를 지정합니다. |

4. 복구 번들을 저장합니다. 터미널에서는 설치가 끝날 때 서명 키와 오브젝트 스토어 자격 증명을 한 번 출력합니다. 로그에 남지 않으며 `--output json`에도 들어가지 않습니다. 언제든 다시 기록할 수 있습니다.

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out`은 소유자만 접근할 수 있는 권한으로 파일을 기록합니다. 없으면 번들이 표준 출력으로 갑니다. `--bws-project <id>`는 키를 Bitwarden Secrets Manager 프로젝트에도 복사합니다. 없으면 키는 복구 번들에만 담겨 머신을 떠납니다.

서버 이미지의 기본값은 `ghcr.io/rediacc/server:latest`입니다. `--image`는 다른 참조를 고르고, `--image-file`은 `docker save` tar를 보내고, `--local-image`는 로컬 Docker에서 `--image`를 저장해 보냅니다. 마지막 둘은 머신에서의 레지스트리 접근을 피합니다.

## 상태 확인

```bash
rdc server status accounts.example.com
```

상태는 건강, 티어, 인증서, 이미지를 보여 줍니다. 기기에 그 도메인의 설치 기록이 없으면 `--machine`과 `--repo`로 대상을 지정합니다.

## 패스키와 구성 스토리지

[구성 스토리지](/ko/docs/config-storage)에는 패스키가 필요하며, 브라우저는 각 패스키를 포털의 도메인에 묶습니다. 서버는 두 값을 자신의 공개 주소에서 가져오므로 `--domain`으로 설치했다면 추가 설정이 필요 없습니다. 서버의 `secrets.env`에 있는 두 변수로 값을 바꿀 수 있습니다.

| 변수 | 값 |
|---|---|
| `WEBAUTHN_ORIGIN` | 포털을 여는 주소. 예: `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | 패스키가 묶이는 도메인. 위 주소의 호스트 또는 그 상위 도메인 |

동작할 수 없는 값을 지정하면 서버가 시작되지 않고, 고쳐야 할 값이 로그에 표시됩니다. IP 주소나 암호화되지 않은 HTTP에서는 브라우저가 패스키를 제공하지 않습니다. 이때 서버는 구성 스토리지 없이 실행되며 그 이유를 로그에 남깁니다.

나중에 도메인을 바꾸면 기존 패스키를 쓸 수 없게 됩니다. 멤버는 복구 키트로 구성 스토리지를 다시 열고 새 패스키를 추가합니다.

## 업데이트

| 구성 요소 | 명령 |
|---|---|
| CLI | `rdc update` |
| 머신의 Rediacc 에이전트 | `rdc machine setup <machine>` |
| 서버 이미지와 템플릿 | `rdc server upgrade <domain>` |

`rdc server upgrade`는 롤백 지점으로 리포지터리를 포크하고, 새 이미지를 놓고, 내장 템플릿이 더 새로우면 다시 적용하고, 재시작합니다. 설치와 마찬가지로 `--image`, `--image-file`, `--local-image`를 받습니다.

## 원격 MCP 엔드포인트

서버는 [원격 MCP 엔드포인트](/ko/docs/ai-agents-mcp-remote)도 `/mcp` 아래에서 호스팅합니다. 따라서 에이전트는 `mcp.<region>.rediacc.cloud` 주소 대신 서버 자체 도메인의 `/mcp/g/<grantId>`에 연결합니다. 여기서는 클라우드와 같은 핸들러가 서버 자체 데이터베이스 위에서 실행되며, 권한 부여당 분당 60회 호출과 동시 5건 호출이라는 같은 한도가 적용됩니다.

도구 호출은 조직이 관리하는 데몬에서 실행됩니다. 데몬은 `rdc serve --mode daemon`으로 시작하고, `REDIACC_TOKEN`에는 소유자나 관리자가 만든, `proxy:exec` 및 `audit:write` 범위를 가진 토큰을 설정합니다([프록시와 실행기](/ko/docs/proxy-and-executor) 참고). 서버는 `EXECUTOR_URL` 설정으로 데몬에 접속하며, 하나의 설치가 여러 조직을 서비스할 때는 조직에 저장된 실행기 URL로 접속합니다. URL은 HTTPS여야 하고, HTTP는 루프백 주소로만 허용되며, 저장된 CA 인증서가 데몬의 인증서를 고정합니다. 사용할 수 있는 데몬이 없는 조직은 `EXECUTOR_NOT_MAPPED` 또는 `EXECUTOR_ENDPOINT_REFUSED`를 받으며, 다른 조직의 데몬에 연결되는 일은 없습니다. 명령에 필요한 라이선스는 그 명령을 호출한 사람의 이름으로 발급됩니다.

클라우드와의 차이는 다음과 같습니다.

- 경로에 Cloudflare가 없습니다. 클라우드에서 Worker 시크릿으로 보관하는 시크릿은 여기서는 서버 호스트의 환경 변수나 구성이므로, Worker 시크릿이라는 경계 대신 그 호스트에 대한 접근 권한이 경계가 됩니다.
- 요청 서명 키 두 개는 프로세스마다 무작위로 만들어집니다. 재시작 중이던 로그인이나 확인은 다시 요청됩니다.
- 메타데이터 문서로 등록하는 OAuth 클라이언트는 서버가 그 문서를 가져올 수 있어야 하므로, 인터넷에 연결되지 않은 호스트에서는 등록할 수 없습니다. 에이전트 베어러 토큰은 그대로 사용할 수 있습니다.

## 관련 문서

- [온프레미스 라이선스](/ko/docs/on-premise-licensing): 위임 인증서와 갱신
- [온프레미스 오프라인과 CLI](/ko/docs/on-premise-offline): 에어갭 설치와 서버에서 설치하는 CLI
- [라이선스 체인과 위임](/ko/docs/license-chain)
- [릴리스 채널](/ko/docs/release-channels)
