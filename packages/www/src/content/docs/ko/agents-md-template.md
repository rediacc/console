---
title: AI 어시스턴트용 AGENTS.md 템플릿
description: Claude Code, Cursor 등 AI 코딩 어시스턴트가 Rediacc 인프라와 함께 일하도록 설정하는 복사해서 붙여 넣는 템플릿.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: ko
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

AI 코딩 어시스턴트는 존재하지 않는 `rdc` 플래그를 지어내고, 물어보지 않고서는 리포지터리 이름을 머신에 연결하지 못합니다. 짧은 지침 파일 하나로 두 문제가 모두 해결됩니다. 아래 블록을 프로젝트의 `CLAUDE.md`, `.cursorrules` 또는 도구가 읽는 파일에 붙여 넣으세요.

## 템플릿

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## 맞춤 설정

1. `<machine>`과 `<repo>`를 실제 이름으로 바꿉니다.
2. `rdc repo list`를 실행해 리포지터리를 머신, GUID와 함께 나열합니다.
3. `rdc machine status <machine>`을 실행해 머신에 연결할 수 있는지 확인합니다.
4. `rdc --help-all`을 실행해 모든 명령을 확인합니다.

## 도구별로 읽는 파일

| 도구 | 파일 |
|---|---|
| Claude Code | 프로젝트 루트의 `CLAUDE.md` |
| Cursor | 프로젝트 루트의 `.cursorrules` |
| Cline | 시스템 프롬프트 또는 프로젝트 지침 |
| Windsurf | 프로젝트 루트의 `.windsurfrules` |

## 관련 문서

- [Claude Code 설정](/en/docs/ai-agents-claude-code)
- [JSON 출력 레퍼런스](/en/docs/ai-agents-json-output)
- [AI 에이전트 안전](/en/docs/ai-agents-safety)
