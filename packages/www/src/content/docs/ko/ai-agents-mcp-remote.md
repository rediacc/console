---
title: 원격 MCP 서버
description: "컴퓨터에 아무것도 설치하지 않고 claude.ai 연결하기: 원격 MCP 서버, 로그인, 권한 부여가 허용하는 범위, 토큰 수명, 리전, 제한."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: ko
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

claude.ai나 비슷한 AI 앱을 연결하려면 포털에서 권한 부여를 만들고, 앱에 그 URL을 입력한 다음 로그인하세요. 컴퓨터에 설치할 것은 없습니다. 원격 MCP 서버를 쓰면 에이전트의 머신에 `rdc`를 설치하지 않고도 에이전트가 구성 하나에 접근할 수 있습니다. 각 에이전트는 권한 부여의 URL `https://mcp.<region>.rediacc.cloud/g/<grantId>`에 연결합니다. 권한 부여는 구성 하나, 만료, 범위를 정합니다. 범위에는 읽기 전용 플래그, 도구 허용 목록, 머신과 리포지터리 이름 패턴이 있습니다. 도구 호출은 조직의 실행기에서 실행됩니다. Rediacc가 호스팅하는 실행기는 권한 부여의 머신과 리포지터리를 그 시크릿과 함께, 그리고 구성의 SSH 키와 설정을 작업 메모리에서 엽니다. 권한 부여가 끝날 때까지 호출 사이에도 이를 열어 둘 수 있습니다([자세히](/ko/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## 에이전트 연결

1. 계정 포털에서 구성에 대한 권한 부여를 만들고 URL을 복사합니다.
2. URL을 MCP 클라이언트에 추가합니다.
3. 클라이언트가 요청하면 로그인하거나(OAuth), 권한 부여의 에이전트 베어러 토큰을 보냅니다.

두 가지 자격 증명 형태 모두 권한 부여를 식별합니다. URL의 권한 부여 id는 이름일 뿐입니다.

| 형태 | 용도 | 전송 방식 |
|---|---|---|
| OAuth 액세스 토큰 | claude.ai 같은 대화형 클라이언트 | `Authorization: Bearer <token>` |
| 에이전트 베어러 `rmcp_<grantId>.<secret>` | 헤드리스 에이전트 | `Authorization: Bearer` 또는 `x-api-key` |

쿼리 문자열의 자격 증명은 400으로 거부됩니다. 없거나, 만료되었거나, 다른 권한 부여용으로 발급된 OAuth 토큰은 권한 부여의 보호 리소스 문서를 가리키는 `WWW-Authenticate` 헤더와 함께 401을 받으므로, 클라이언트가 갱신하거나 다시 로그인합니다. 알 수 없는 권한 부여, 잘못된 시크릿, 다른 권한 부여의 베어러는 모두 본문 없는 401 하나를 받습니다.

## OAuth

서버는 PKCE(S256만)를 쓰는 OAuth 2.1 인증 서버입니다. 클라이언트는 Client ID Metadata Document 또는 동적 클라이언트 등록으로 등록합니다. 검색은 `/.well-known/oauth-authorization-server`와, 권한 부여별로 `/.well-known/oauth-protected-resource/g/<grantId>`에서 시작합니다.

클라이언트는 `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`를 보냅니다. 인증은 리소스가 지정한 권한 부여에 대해서만 완료되며, 토큰은 그 권한 부여의 URL에서만 동작합니다.

| 토큰 | 수명 |
|---|---|
| 액세스 토큰 | 1시간과 권한 부여의 남은 시간 중 짧은 쪽 |
| 리프레시 토큰 | 30일과 권한 부여의 남은 시간 중 짧은 쪽 |

토큰은 권한 부여보다 오래 살지 않습니다. 리프레시 토큰은 순환되며, 같은 것을 두 번 제시하면 권한 부여의 OAuth 세션이 폐기됩니다.

## 범위

권한 부여는 지정된 구성 하나만 서비스합니다. 다른 구성을 지정한 도구 호출은 아무것도 실행되기 전에 `REDIACC_GRANT_SCOPE`로 거부됩니다. 구성이 여러 개인 사용자는 구성마다 권한 부여 하나씩을 인증합니다. 허용 목록 밖의 도구나 읽기 전용 권한 부여 아래의 쓰기 도구는 도구 목록에 없으며 호출하면 거부됩니다.

원본에서 작업할 수 있는 에이전트도 변경할 때마다 승인이 필요합니다. 에이전트가 권한을 만든 사람에게 링크와 코드를 보여 주고, 그 사람이 바로 그 명령을 패스키로 승인합니다. 복사본 변경에는 승인이 필요 없습니다.

원본을 삭제하려면 더 많은 절차가 필요합니다. 권한을 만들 때 에이전트가 삭제를 요청할 수 있다고 본인이 체크할 수 있습니다. 그러면 매번 전용 페이지가 표시되고, 패스키로 확인한 뒤 앱 이름을 입력합니다. 삭제되면 앱은 즉시 중지되고 머신은 디스크를 최소 7일 동안 보관합니다. 그동안 `rdc repo undelete`로 되돌리고 `rdc repo up`으로 시작할 수 있으며, 포털의 해당 머신 페이지에서 "삭제됨"에 표시됩니다. 그 후에는 백업이 있는 경우에만 백업으로 되돌릴 수 있습니다. 체크하지 않은 권한은 원본을 절대 삭제하지 않으며, 조직은 모든 구성원에게 이를 금지할 수 있습니다. 자체 호스팅 서버에는 이 체크가 없으며, 연결된 에이전트가 원본을 삭제하지 않습니다.

## 리전

권한 부여 id는 `eu_`처럼 리전으로 시작합니다. 다른 리전 서버에서 그 권한 부여를 요청하면 421과 올바른 URL로 응답합니다.

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## 만료된 권한 부여와 한도

만료되었거나, 폐기되었거나, 구성 키 순환으로 키를 잃은 권한 부여도 `initialize`와 도구 목록에는 응답합니다. 이후 각 도구 호출은 사용자가 열어서 다시 인증하는 `reauthUrl`과 함께 `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED`, `REDIACC_KEY_ROTATED`를 돌려줍니다.

각 권한 부여는 분당 60회 호출과 동시 처리 5건을 허용합니다. 둘 중 하나를 넘는 호출은 `retryAfterSeconds`와 함께 `REDIACC_RATE_LIMITED`를 돌려줍니다.

## 관련 문서

- [MCP 서버 설정](/ko/docs/ai-agents-mcp)
- [도구 레퍼런스](/ko/docs/ai-agents-mcp-tools)
- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
