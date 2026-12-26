---
title: "온프레미스 오프라인과 CLI"
description: "에어갭 머신에 서버를 설치하고, 온프레미스 서버에서 CLI를 설치하고 업데이트합니다."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: ko
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 온프레미스 오프라인과 CLI

에어갭 머신은 다른 곳에서 만든 서명된 번들로 설치합니다. 서버가 실행되고 나면 그 서버에서 CLI를 설치하고, 그 서버에서 업데이트하도록 설정할 수 있습니다. 표준 설치는 [온프레미스 설치](/ko/docs/on-premise)를 참고하세요.

## 에어갭 머신에 설치

1. 인터넷에 연결된 머신에서 번들을 만듭니다.

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   명령은 서명자 핑거프린트를 출력합니다. 번들과는 다른 경로로 에어갭 쪽에 전달하세요.

2. 번들을 머신에 접근할 수 있는 워크스테이션으로 옮기고 설치를 시작합니다.

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   설치는 번들을 검증하고, 상위로는 아무것도 호출하지 않으며, 라이선스 단계에서 멈춥니다. 인증서 요청 파일을 기록합니다. 오프라인에서는 `--tls byo`만 동작합니다.

3. 온라인이고 로그인된 머신에서 인증서를 발급합니다.

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. 2단계의 설치를 `--cert cert.json`과 함께 다시 실행합니다.

업그레이드도 같은 방식으로 `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`로 합니다.

## 서버에서 CLI 설치

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

스크립트는 서버에서 CLI를 내려받고, 서버에서 업데이트 채널을 읽고, 서버를 가리키는 기본 구성을 작성합니다. 이후 `rdc update`는 서버를 확인합니다. 채널 변수는 필요 없습니다.

인터넷에 접근할 수 없다면 업데이트가 공개 CDN이 아닌 서버에서 오도록 릴리스 위치도 설정하세요.

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## 여러 서버 사용

이름이 있는 구성은 환경을 서로 분리합니다. 각 구성은 자체 계정 서버 URL과 API 토큰을 저장하므로, 구성을 바꾸면 전체 컨텍스트가 바뀝니다.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## 변수

| 변수 | 사용처 | 용도 |
|---|---|---|
| `REDIACC_SERVER_URL` | 설치 스크립트 | 계정 서버 URL |
| `REDIACC_RELEASES_URL` | 설치 스크립트, 업데이터 | 릴리스 엔드포인트. 기본값: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | 설치 스크립트 | 서버에서 감지한 업데이트 채널을 재정의 |
| `REDIACC_ACCOUNT_SERVER` | CLI | 모든 명령의 계정 서버를 재정의 |
| `REDIACC_UPDATE_CHANNEL` | CLI | `rdc update`의 채널을 재정의 |

CLI는 서버의 암호화 공개 키, 지원되는 최소 CLI 버전, 업데이트 채널을 서버 자체에서 알아내므로 서버 URL만 있으면 됩니다.

## 관련 문서

- [온프레미스 설치](/ko/docs/on-premise)
- [온프레미스 라이선스](/ko/docs/on-premise-licensing)
- [릴리스 채널](/ko/docs/release-channels)
