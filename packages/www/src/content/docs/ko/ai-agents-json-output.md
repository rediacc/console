---
title: JSON 출력 레퍼런스
description: rdc JSON 출력 엔벨로프, 오류 필드, 다음 작업 힌트, 드라이 런 출력에 대한 레퍼런스.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: ko
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

모든 `rdc` 명령은 결과를 JSON 엔벨로프 하나로 출력할 수 있으므로, 스크립트나 AI 에이전트는 텍스트가 아니라 고정된 형태를 파싱합니다. `rdc`가 터미널 없이 실행되면(파이프, 서브셸, 에이전트가 생성한 경우) 출력은 저절로 JSON으로 바뀝니다. 강제하려면 `--output json`(또는 `-o json`)을 추가하세요.

## 엔벨로프

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| 필드 | 유형 | 설명 |
|-------|------|-------------|
| `success` | boolean | 명령이 완료되었는지 여부 |
| `command` | string | `repo up` 같은 전체 명령 경로 |
| `data` | object, array 또는 null | 성공 시 페이로드, 오류 시 `null` |
| `errors` | array 또는 null | 실패 시 오류 객체, 성공 시 `null` |
| `warnings` | string[] | 치명적이지 않은 경고 |
| `metrics` | object | `duration_ms` 같은 실행 메타데이터 |

토큰 사용을 줄이려면 `--fields`로 페이로드를 선택한 키로 제한하세요.

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## 오류

실패한 명령은 `success: false`, `data: null`, 하나 이상의 오류 객체를 돌려줍니다.

| 필드 | 유형 | 설명 |
|-------|------|-------------|
| `code` | string | `NOT_FOUND` 같은 안정적이고 기계가 읽을 수 있는 코드 |
| `message` | string | 사람이 읽을 수 있는 설명 |
| `retryable` | boolean | 같은 명령을 다시 시도하면 성공할 수 있는지 여부 |
| `guidance` | string | 자유 형식 힌트(레거시. `next` 사용 권장) |
| `next` | object | 구조화된 다음 작업 힌트. 복구 방법이 정해진 오류에만 있음 |

`NETWORK_ERROR`, `RATE_LIMITED`, `API_ERROR`와, 메시지에 적힌 초가 지난 뒤의 호스팅 MCP 서버 `REDIACC_RATE_LIMITED`만 재시도할 수 있습니다. 인증, 찾을 수 없음, 잘못된 인수 오류는 먼저 고쳐야 합니다.

### MCP 도구 호출의 오류 코드

MCP 도구 결과는 같은 오류 코드를 `structuredContent.code`에 담습니다. CLI 규약의 코드 외에 MCP 계층이 자체 코드 다섯 개를 발생시키고, 호스팅 서버는 `REDIACC_RATE_LIMITED`를 더합니다.

| 코드 | 의미 |
|------|------|
| `REDIACC_GRANT_EXPIRED` | 권한 부여의 유효 기간이 지났습니다. 결과에는 새로 받을 수 있는 `reauthUrl`이 들어 있습니다. |
| `REDIACC_GRANT_REVOKED` | 계정에서 권한 부여가 취소되었습니다. |
| `REDIACC_KEY_ROTATED` | 권한 부여를 만든 뒤 구성 키가 교체되어 권한 부여를 다시 승인해야 합니다. |
| `POLICY_DENIED` | 옵트인 설정이나 조직의 정책 상한이 이 도구를 허용하지 않습니다. |
| `NEEDS_CONFIRMATION` | 호출을 실행하기 전에 사용자의 확인이 필요합니다. |
| `REDIACC_RATE_LIMITED` | 권한 부여 하나당 분당 60회를 넘는 호출이나 동시 5건을 넘는 호출이 있었습니다. 메시지에 기다려야 할 시간이 초 단위로 표시됩니다. |

구성을 바꾸는 명령을 실행하는 실행기는 `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED`, `AUDIT_UNAVAILABLE`로 응답할 수도 있고, 실행기가 잃어버린 세션에는 `EXECUTOR_SESSION_UNKNOWN`으로 응답합니다. [프록시와 실행기](/ko/docs/proxy-and-executor)를 참고하세요.

### 구조화된 다음 작업 힌트

`PRECONDITION_MISMATCH` 같은 오류에서 `next`는 사용자에게 제안할 정확한 명령을 나열합니다. 에이전트는 `next.options[].run`을 그대로 전달하며 자신의 명령을 지어내지 않습니다.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary`는 한 줄짜리 결정이고, `next.options[]`는 대안을 담으며, 각 옵션에는 `description`과 `run` 명령이 있습니다.

### 실패 힌트와 피드백

명령이 실패하면(사용법 오류를 제외한 0이 아닌 모든 종료) `rdc`는 stderr에 `Unexpected? rdc feedback report --last`를 출력합니다. JSON 출력에서는 같은 안내가 `next.options[]`에 들어갑니다. 힌트는 사용법 오류와 실패한 `rdc feedback` 명령에는 없습니다. `REDIACC_FEEDBACK_HINT=0`으로 끌 수 있습니다.

`rdc feedback report`는 전송될 내용을 정확히 출력합니다. `--yes`를 주거나 사람이 확인하기 전에는 아무것도 전송되지 않습니다.

## 드라이 런

다음 명령은 `--dry-run`을 받으며 `data`에 `"dryRun": true`를 담아 일어날 일을 보고합니다. `repo up`, `repo down`, `repo delete`, `repo sync upload`, `repo sync download`입니다. 이를 받는 다른 명령은 `rdc <command> --help`에 나열됩니다.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## 엔벨로프 파싱

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## 관련 문서

- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
- [AGENTS.md 템플릿](/ko/docs/agents-md-template)
- [MCP 서버 설정](/ko/docs/ai-agents-mcp)
- [원격 MCP 서버](/ko/docs/ai-agents-mcp-remote)
