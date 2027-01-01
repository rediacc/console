---
title: AI 에이전트 안전과 가드레일
description: Rediacc가 AI 코딩 어시스턴트의 시크릿 유출, 자격 증명 덮어쓰기, 권한 상승을 막는 방식. 모든 표면에 하나의 결정, 옵트인과 정책 상한, 해시 체인 감사 로그.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: ko
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Claude Code, Cursor, Gemini CLI, Copilot CLI 같은 어시스턴트가 `rdc`를 구동하면 CLI가 이를 감지하고, 키보드 앞의 사람보다 더 엄격한 규칙을 적용합니다. 가드레일은 에이전트가 말로 빠져나가려 해도 유지됩니다.

## 에이전트가 할 수 있는 일과 없는 일

- **허용:** 시크릿이 마스킹된 구성 읽기(`config show`, `config field get`)와, 공개 필드만 바뀌거나 올바른 `--current`가 함께 주어지는 `config field set`.
- **거부되며 사람을 위한 대안이 있음:** 모든 `--reveal`(`--digest` 사용), 리포지터리 없는 `term connect <machine>`(리포지터리를 포크하고 포크에 연결).
- **거부되며 재정의 없음:** 모든 형태의 `config edit`, `config field rotate`, 구성 백업의 복원, `vault disable`. 구성에 있는 정책, 계정 서버, 구성 저장소 연결, AI 제공업체의 주소, 클라우드 제공업체 모듈의 소스, rdc가 머신에 설치하는 프로그램의 경로를 바꾸는 것도 마찬가지입니다. 이런 작업은 사람이 터미널에서 합니다.
- **옵트인 없이는 거부됨:** 그랜드(프로덕션) 리포지터리 변경, 머신에 로그인할 수 있는 사람 변경(`config access`, `machine access`), 클러스터와 데이터스토어 수명 주기 작업.

모든 거부는 [감사 로그](/ko/docs/ai-agents-safety-audit)에 기록됩니다. 구성에는 모든 리포지터리의 디스크 키가 들어 있으므로 구성 문서 전체를 편집하는 작업에는 에이전트 경로가 없습니다.

## 에이전트 감지 방식

CLI는 `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI`, `COPILOT_CLI`가 `1`이거나 `CURSOR_TRACE_ID`가 설정되어 있으면, 자신의 환경이나 Linux에서는 모든 부모 프로세스의 환경에서 프로세스를 에이전트로 취급합니다. 따라서 자신의 변수를 지우는 에이전트도 감지됩니다. 감지는 끌 수 없으며, 원격 MCP 호출은 항상 에이전트 호출로 칩니다.

## 하나의 결정: 옵트인과 정책 상한

CLI, 두 MCP 서버, `rdc --proxy`, 웹 콘솔은 하나의 결정을 공유하므로 같은 것을 거부하고 같은 것을 허용합니다. 에이전트는 두 조건이 모두 성립하는 곳에서만 동작합니다.

1. **정책 상한.** 팀 정책으로 좁혀진 조직 정책이 호출자가 사용할 수 있는 명령, 머신, 리포지터리와, 그랜드 리포지터리 변경과 클러스터 작업이 아예 허용되는지를 정합니다. 정책 기록이 없으면 소유자와 관리자는 동작할 수 있고 구성원은 할 수 없습니다. 명령 서비스를 통해서는 원본 앱을 변경하려면 그 단계 하나를 위한 사람의 패스키도 필요합니다. 연결된 어떤 AI도 그런 변경을 하지 않으며, 사람 없이 실행되는 작업도 마찬가지입니다. 저장된 구성의 조직 정책은 소유자와 관리자만 작성하며, 팀 관리자는 해당 팀의 정책도 작성할 수 있습니다. 로컬 구성 파일은 자체 정책을 담을 수 있으며, `rdc`는 사람만 그 정책을 바꿀 수 있게 합니다([보안 모델](/ko/docs/security-model#policy)).
2. **사람의 옵트인.** 상한 안에서 사람이 에이전트가 바꿀 수 있는 그랜드 리포지터리나 클러스터를 지정합니다.
   - **로컬 에이전트:** 터미널에서 `REDIACC_ALLOW_GRAND_REPO`(리포지터리 이름 또는 `*`) 또는 `REDIACC_ALLOW_CLUSTER_OPS`(클러스터 이름 또는 `*`)를 내보낸 뒤 에이전트를 시작합니다. 에이전트가 세션 도중에 설정한 변수는 인정되지 않습니다.
   - **원격 에이전트:** 옵트인은 권한 부여의 일부입니다([원격 MCP 서버](/ko/docs/ai-agents-mcp-remote)).

옵트인은 상한을 넓히지 않습니다. 포크에는 옵트인이 필요 없으며, CLI가 식별할 수 없는 리포지터리는 그랜드로 칩니다.

이 검사는 Windows에서 Linux와 macOS보다 약합니다. CLI가 옵트인을 검증할 수 없으면 이를 거부하고 검증을 쓸 수 없었다고 알립니다. `rdc`를 다시 설치하면 해결됩니다.

`repo delete` 같은 그랜드 리포지터리의 파괴적인 변경은 여전히 먼저 묻습니다. MCP 클라이언트는 프롬프트를 보여 주고, CLI에서는 사람이 `--confirm-grand <repo>`로 명령을 다시 실행합니다.

각 거부에는 `POLICY_DENIED`, `GRAND_REPO_DENIED`, `AGENT_OPT_IN_MISSING` 같은 안정적인 오류 코드가 있으므로 스크립트는 코드로 분기합니다([JSON 출력](/ko/docs/ai-agents-json-output)).

## 행동 모델의 한계

가드레일은 암호학적이 아니라 행동적입니다. 구성 파일과 같은 사용자로 실행되는 에이전트는 로컬 정책을 포함해 파일을 직접 읽고 바꿀 수 있습니다. 암호학적 강제를 원하면 서버가 `--current` 전제 조건이 맞지 않는 쓰기를 거부하는 [암호화된 구성 저장소](/ko/docs/config-storage)를 사용하세요.

## Rediacc가 격리하지 않는 것

가드레일은 Rediacc 자체의 리소스를 보호하며, 자격 증명이 리포지터리 안에 있는 서드파티 서비스는 보호하지 않습니다. 포크는 `.env` 파일을 포함해 부모의 디스크를 복사합니다. [시크릿, 마스킹, 포크](/ko/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate)를 참고하세요.

## 관련 문서

- [시크릿과 마스킹](/ko/docs/ai-agents-safety-secrets)
- [감사 로그](/ko/docs/ai-agents-safety-audit)
- [MCP 서버 설정](/ko/docs/ai-agents-mcp)
- [보안 모델](/ko/docs/security-model)
