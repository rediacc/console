---
title: AI 에이전트 작업의 감사 로그
description: rdc로 수행한 모든 구성 변경, 거부, reveal을 기록하는 변조 감지형 로컬 감사 로그를 읽고 검증합니다.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: ko
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

`rdc`를 통해 이루어진 구성의 모든 변경, 모든 거부, 모든 `--reveal` 허용은 로컬 감사 로그에 한 줄씩 기록됩니다. 각 줄에는 바로 앞 줄의 해시가 들어 있어서, 어느 한 줄을 수정하거나 삭제하면 그 뒤의 모든 줄에서 체인이 끊어집니다. 로그에는 시크릿 값이 전혀 들어가지 않으므로 보안 검토자와 공유하거나 버그 보고서에 첨부해도 안전합니다. 이 체인에는 한계가 있습니다. 로그는 `rdc`가 실행되는 컴퓨터의 파일이므로, 그 컴퓨터를 제어하는 사람은 파일 전체를 바꿔치기할 수 있습니다.

## 한 줄에 기록되는 내용

각 줄은 JSON이며 시간, 행위자(`human`, 또는 식별 신호가 붙은 `agent`), 명령, 건드린 구성 경로, 결과, 이전 줄의 해시를 담습니다. 결과는 `ok`, `refused`(사유 포함), `reveal_granted` 중 하나입니다.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

로그는 사용자의 Rediacc 구성 디렉터리에 있고, 해당 사용자만 읽을 수 있으며, 10MB에서 순환됩니다. 암호화된 구성 저장소를 쓰는 조직에서는 서버가 조직과 날짜별로 두 번째 체인을 유지합니다.

## 로그 읽기

1. 최근 항목 나열: `rdc config audit log --since 24h`.
2. 경로로 좁히기: `rdc config audit log --path '/credentials/*'`.
3. 에이전트 작업만 보기: `rdc config audit log --actor agent`.
4. 새 항목을 실시간으로 따라가기: `rdc config audit tail` (Ctrl+C로 중지).

## 체인 검증

`rdc config audit verify`를 실행합니다. 항목 N개에 걸쳐 체인이 온전하다고 알려 주거나, 파일이 수정되었거나 손상된 첫 번째 줄을 알려 줍니다.

## 로그에 절대 들어가지 않는 것

- 평문 시크릿 값, 암호, 토큰, SSH 키.
- 실패한 `--current` 검사의 이전 값과 새 값. 8자 다이제스트 접두사만 나타납니다.

## 관련 문서

- [AI 에이전트 안전](/ko/docs/ai-agents-safety)
- [시크릿, 마스킹, 포크](/ko/docs/ai-agents-safety-secrets)
- [보안 모델](/ko/docs/security-model)
