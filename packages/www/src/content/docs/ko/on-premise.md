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
sourceHash: "ad1d0279cc629974"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 온프레미스 설치

Rediacc는 고객이 통제하는 인프라에서 계정 서버, 웹 포털, CLI 배포를 실행할 수 있습니다. `rdc server install`은 SSH로 접근할 수 있는 머신에서 전체 작업을 처리합니다. 머신 점검, renet 설정, DNS, TLS, 키 생성, 라이선스, 시작, 소유자 계정입니다. 등록된 계정이 필요합니다(`rdc auth login`). 이후 서버는 요금제 한도 안에서 자체 라이선스를 관리합니다.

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
   | `letsencrypt` | 인터넷에서 접근 가능한 80번과 443번 포트. `--cert-email`이 만료 알림을 받습니다. |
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

## 업데이트

| 구성 요소 | 명령 |
|---|---|
| CLI | `rdc update` |
| 머신의 renet | `rdc machine setup <machine>` |
| 서버 이미지와 템플릿 | `rdc server upgrade <domain>` |

`rdc server upgrade`는 롤백 지점으로 리포지토리를 포크하고, 새 이미지를 놓고, 내장 템플릿이 더 새로우면 다시 적용하고, 재시작합니다. 설치와 마찬가지로 `--image`, `--image-file`, `--local-image`를 받습니다.

## 관련 문서

- [온프레미스 라이선스](/en/docs/on-premise-licensing): 위임 인증서와 갱신
- [온프레미스 오프라인과 CLI](/en/docs/on-premise-offline): 에어갭 설치와 서버에서 설치하는 CLI
- [라이선스 체인과 위임](/en/docs/license-chain)
- [릴리스 채널](/en/docs/release-channels)
