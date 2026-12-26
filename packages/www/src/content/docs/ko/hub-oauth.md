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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Hub OAuth

Hub는 표준 OAuth2 공급자라면 무엇이든 사용할 수 있습니다. 설정은 Hub 서비스 옆의 `hub/.env`에 있는 환경 변수입니다. 설정 방법은 [Hub](/ko/docs/hub)를 참고하세요.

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
| `HUB_ALLOWED_GROUPS` | 구성원의 로그인을 허용할 그룹, 쉼표로 구분. 모든 사용자를 허용하려면 `*` 하나만 지정 | 예 |
| `HUB_OAUTH_GROUPS_PATH` | userinfo JSON에서 그룹까지의 점 경로, 기본값은 사용자 이름 옆의 `groups` | 아니요 |
| `HUB_ADMIN_USERS` | 관리자의 사용자 이름, 쉼표로 구분 | 아니요 |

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

공급자에 로그인하는 것만으로는 충분하지 않습니다. Hub는 사용자가 속한 그룹 중 하나가 `HUB_ALLOWED_GROUPS`에 있을 때만 그 사용자를 들여보냅니다. 그룹은 userinfo 응답에서 읽으며, 기본값은 사용자 이름 옆의 `groups` 필드입니다. `HUB_ALLOWED_GROUPS`가 없으면 모든 로그인이 거부됩니다. 값을 `*` 하나만 지정하면 공급자에 로그인할 수 있는 모든 사용자가 들어올 수 있습니다.

GitHub는 이 응답에 그룹을 보내지 않으므로 그룹 이름은 GitHub에서 동작하지 않으며, `*`는 모든 GitHub 계정을 들여보냅니다. 접근을 제한해야 한다면 그룹을 보내는 공급자를 사용하세요.

로그인은 최대 24시간 유지됩니다. 로그아웃하거나, `sudo renet hub signout <username>` 또는 `--all`을 실행하거나, 로그인 설정을 바꾼 상태로 Hub를 다시 시작하면 그보다 일찍 끝납니다. 그 밖의 재시작은 아무도 로그아웃시키지 않습니다.

공급자에서 사용자를 삭제하면 다음 로그인부터 적용됩니다. 지금 바로 접근을 끝내는 방법은 [Hub 운영](/ko/docs/hub-operations)에 나와 있습니다.

먼저 `hub/.env`에 `HUB_ALLOWED_GROUPS`를 설정한 다음 `rdc machine setup <machine>`으로 에이전트를 업데이트하세요.

## 관련 문서

- [Hub](/ko/docs/hub)
- [Hub 구성](/ko/docs/hub-configuration)
- [Hub 운영](/ko/docs/hub-operations)
