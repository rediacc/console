---
title: MCP 서버 설정
description: Model Context Protocol(MCP) 서버로 AI 에이전트를 Rediacc 인프라에 연결합니다.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: ko
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Model Context Protocol(MCP)을 쓰면 AI 에이전트가 셸 명령을 입력하는 대신 `rdc` 작업을 도구로 호출할 수 있습니다. Rediacc는 하나의 도구 레지스트리에서 나온 두 가지 MCP 서버를 제공합니다. 사용자의 머신에서 실행되는 로컬 서버와, 에이전트마다 권한 부여 하나씩을 서비스하는 원격 서버입니다.

| 서버 | 전송 | 시작 방법 | 도구 |
|---|---|---|---|
| 로컬 | stdio | `rdc mcp serve`, 에이전트가 생성 | 모든 도구 |
| 원격 | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | [로컬 전용 도구](/en/docs/ai-agents-mcp-tools#local-only-tools)를 제외한 모두 |

로컬 서버에는 `rdc`가 설치되어 있고 머신이 하나 이상 구성되어 있어야 합니다. 원격 서버에는 구성에 대한 권한 부여가 필요합니다.

## 로컬 서버

`rdc mcp serve`는 stdio로 MCP 서버를 시작합니다. 에이전트가 이를 하위 프로세스로 생성하고, 도구를 호출할 때마다 기존 구성과 SSH 키로 해당 `rdc` 명령을 실행합니다. 호출 사이에 유지되는 것은 없습니다.

### Claude Code

1. 프로젝트의 `.mcp.json`에 서버를 추가합니다.

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. 이름이 있는 구성을 쓰려면 `args`에 `"--config", "production"`을 덧붙입니다.
3. Claude Code가 서버를 불러오도록 다시 시작합니다.

### Cursor

1. Settings, MCP Servers, Add Server를 차례로 엽니다.
2. 이름은 `rdc`, 명령은 `rdc mcp serve`, 전송은 stdio로 설정합니다.

### 옵션

| 옵션 | 기본값 | 설명 |
|--------|---------|-------------|
| `--config <name>` | 기본 구성 | 모든 명령에 사용할 이름 있는 구성 |
| `--timeout <ms>` | `120000` | 명령 제한 시간(밀리초) |

제한 시간을 넘긴 명령은 작업 핸들을 돌려줍니다. 에이전트는 작업이 끝날 때까지 `job_wait`와 `job_logs`로 이를 따라갑니다.

## 원격 서버

MCP 서버는 리전마다 하나씩 실행됩니다. 각 에이전트는 권한 부여 하나의 URL에 연결하며, 이 권한 부여는 구성, 만료, 범위를 정합니다. 범위에는 읽기 전용 플래그, 도구 허용 목록, 머신과 리포지토리 이름 패턴이 있습니다. claude.ai 같은 대화형 클라이언트는 OAuth로 로그인하고, 헤드리스 에이전트는 에이전트 베어러 토큰을 보냅니다. 자격 증명, 토큰 수명, 리전, 요청 제한은 [원격 MCP 서버](/en/docs/ai-agents-mcp-remote)에 있습니다.

## 도구

[도구 레퍼런스](/en/docs/ai-agents-mcp-tools)는 모든 도구를 설명, 파괴적 여부와 함께 나열하며 대화 예시도 담고 있습니다.

에이전트가 연결되면 서버는 짧은 소개를 보냅니다. 원본과 포크가 무엇인지, 이 연결로 무엇을 할 수 있는지, 거부된 뒤에 무엇을 해야 하는지 알려 줍니다. `help` 도구는 모든 `rdc` 명령과 영어 문서를 검색합니다. 정확한 명령줄, 이를 실행하는 도구(있는 경우), 문서 페이지로 답합니다. 모든 연결에 포함되며 아무것도 변경하지 않습니다.

일부 AI 앱은 서버의 모든 도구를 한꺼번에 불러옵니다. 이런 앱에는 그랜트를 만들 때 **필수 도구 20개 채우기** 항목을 선택하세요. 필요할 때 도구를 찾는 앱은 전체 목록에서 가장 잘 작동합니다.

거부된 호출은 무엇이 부족한지 알려 주고, 사람이 조치할 수 있으면 명령이나 페이지를 알려 줍니다.

## 안전

그랜드(원본) 리포지토리는 에이전트가 시작하기 전에 사람이 옵트인하고 조직 정책이 허용하는 경우가 아니면 에이전트에게 닫혀 있습니다. 포크에는 옵트인이 필요 없습니다.

1. 서버를 호스팅하는 에이전트를 실행하기 전에 터미널에서 옵트인을 내보냅니다.

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. 같은 터미널에서 에이전트를 시작합니다.

에이전트가 세션 도중에 설정한 변수는 인정되지 않습니다. 리포지토리별 시크릿은 다이제스트로 읽을 수는 있지만 MCP를 통해 쓸 수는 없습니다. 에이전트는 오류의 `next.options[].run` 필드에 있는 명령을 사람에게 전달합니다. [AI 에이전트 안전](/en/docs/ai-agents-safety)과 [리포지토리](/en/docs/repositories-secrets)를 참고하세요.

에이전트가 읽는 텍스트(예: 파일이나 로그)에는 다른 사람이 쓴 지시가 들어 있을 수 있습니다. 포크에서는 에이전트가 사람에게 묻지 않고 그 지시를 따를 수 있으며, 포크에는 원본 데이터의 사본이 들어 있습니다. 신뢰할 수 없는 출처의 파일을 읽는 에이전트에는 읽기 전용 그랜트로 원격 서버를 사용하세요. 서버는 모든 변경을 거부하며, 에이전트는 저장소에서 자체 명령을 실행할 수 없습니다. 저장소 자체의 상태 점검은 시작할 수 있습니다.

## 관련 문서

- [AI 에이전트 안전](/en/docs/ai-agents-safety)
- [Claude Code 설정](/en/docs/ai-agents-claude-code)
- [JSON 출력 레퍼런스](/en/docs/ai-agents-json-output)
