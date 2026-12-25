---
title: Claude Code 설정 가이드
description: 자율적인 Rediacc 인프라 관리를 위해 Claude Code를 설정하는 단계별 가이드.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: ko
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code는 `rdc` CLI를 통해 Rediacc와 함께 동작합니다. 프로젝트 파일 하나로 명령과 규칙을 한 번에 알려 주며, CLI는 Claude Code를 에이전트로 인식해 [에이전트 보호 장치](/en/docs/ai-agents-safety)를 적용합니다. 민감한 변경에는 `--current`가 필요하고, `rdc config edit`는 거부되며, 그랜드 리포지터리는 사람이 허용하지 않는 한 닫혀 있습니다.

## 설정

1. CLI를 설치합니다: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. [AGENTS.md 템플릿](/en/docs/agents-md-template)을 프로젝트 루트에 `CLAUDE.md`로 복사합니다.
3. 프로젝트 디렉터리에서 Claude Code를 시작합니다. 시작할 때 `CLAUDE.md`를 읽고 컨텍스트로 유지합니다.

최소한의 `CLAUDE.md`에는 자주 쓰는 작업과 세 가지 규칙이 필요합니다.

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## 읽기 전용 명령 사전 승인

Claude Code는 `rdc`를 실행하기 전에 권한을 묻습니다. 읽기 전용 점검에서 이 확인을 건너뛰려면 Claude Code 설정에서 다음 패턴을 허용하세요.

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

`rdc repo up`과 `rdc repo delete`는 목록에 넣지 않아야 Claude Code가 매번 묻습니다.

## 작업 예시

머신 점검: `prod-1`의 상태를 물어봅니다. Claude Code가 `rdc machine status prod-1 -o json`을 실행해 머신, 리포지터리, 컨테이너, 서비스를 읽습니다.

리포지터리 배포:

1. `mail`을 `prod-1`에 배포해 달라고 요청합니다.
2. Claude Code가 `rdc repo up mail@prod-1 --dry-run -o json`으로 미리 확인합니다.
3. 승인하면 `rdc repo up mail@prod-1 --yes`를 실행합니다.

비정상 컨테이너 진단:

1. Claude Code가 `rdc machine status prod-1 --containers -o json --fields name,status,repository`로 컨테이너 상태를 나열합니다.
2. `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`으로 최근 로그를 읽습니다.

파일 동기화: `rdc repo sync upload mail@prod-1 --local ./config --dry-run`은 미리 보기이고, `--dry-run` 없이 같은 명령을 실행하면 전송됩니다.

## 팁

- Claude Code는 터미널 없이 실행되므로 출력이 이미 JSON이며 `-o json`은 선택 사항입니다.
- `rdc --help-all`로 Claude Code가 모든 명령을 파악할 수 있습니다.
- 일부 키만 필요할 때 `--fields`는 컨텍스트 사용량을 낮춰 줍니다.
- 전제 조건이 실패하면 Claude Code는 오류의 `next.options[].run` 필드에 있는 명령을 사용자에게 그대로 전달합니다.

## 관련 문서

- [AI 에이전트 안전](/en/docs/ai-agents-safety)
- [MCP 서버 설정](/en/docs/ai-agents-mcp)
- [JSON 출력 레퍼런스](/en/docs/ai-agents-json-output)
