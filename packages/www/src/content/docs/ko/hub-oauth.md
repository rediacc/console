---
title: "Hub OAuth"
description: "Hub를 Nextcloud, Keycloak, GitHub 같은 OAuth2 공급자에 연결합니다."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: ko
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub OAuth

Hub는 표준 OAuth2 공급자라면 무엇이든 사용할 수 있습니다. 설정은 Hub 서비스 옆의 `hub/.env`에 있는 환경 변수입니다. 설정 방법은 [Hub](/en/docs/hub)를 참고하세요.

## 변수

| 변수 | 의미 | 필수 |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 클라이언트 ID | 예 |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 클라이언트 시크릿 | 예 |
| `HUB_OAUTH_AUTHORIZE_URL` | 공급자의 authorize 엔드포인트 | 예 |
| `HUB_OAUTH_TOKEN_URL` | 공급자의 token 엔드포인트 | 예 |
| `HUB_OAUTH_USERINFO_URL` | 공급자의 userinfo 엔드포인트 | 예 |
| `HUB_OAUTH_USERINFO_PATH` | userinfo JSON에서 사용자 이름까지의 점 경로 | 예 |
| `HUB_OAUTH_REDIRECT_URI` | 콜백 URL 재정의. 비어 있으면 자동 계산 | 아니요 |
| `HUB_OAUTH_SCOPES` | 추가 스코프, 공백으로 구분 | 아니요 |
| `HUB_SESSION_SECRET` | 세션 쿠키 서명용 16진수 문자열, 32바이트 이상 | 권장 |

userinfo 경로는 JSON 응답 안을 가리키는 점으로 구분된 경로입니다. `{"ocs":{"data":{"id":"alice"}}}`라면 `ocs.data.id`를 사용합니다.

## 공급자별 설정

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

설정된 공급자로 인증할 수 있는 사용자는 누구나 환경을 열 수 있습니다. 접근 제한은 공급자 쪽에서 하세요. 예를 들어 전용 OAuth 애플리케이션이나 그룹 정책을 사용합니다.

## 관련 문서

- [Hub](/en/docs/hub)
- [Hub 구성](/en/docs/hub-configuration)
- [Hub 운영](/en/docs/hub-operations)
