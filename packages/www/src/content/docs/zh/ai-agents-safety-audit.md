---
title: AI 代理操作的审计日志
description: 读取并验证防篡改的本地审计日志，它记录通过 rdc 进行的每一次配置变更、拒绝和显示明文。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: zh
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

通过 `rdc` 进行的每一次配置变更、每一次拒绝和每一次 `--reveal` 授权，都会向本地审计日志写入一行。每一行都带有前一行的哈希，因此编辑或删除任何一行，都会破坏其后所有行的链。日志从不包含密钥值，所以可以放心地分享给安全评审人员，或附在错误报告中。这条链有一个局限：日志是运行 `rdc` 的计算机上的一个文件，因此控制那台计算机的人仍然可以替换整个文件。

## 每一行记录什么

每一行是一个 JSON，包含时间、行为者（`human`，或带有识别信号的 `agent`）、命令、涉及的配置路径、结果以及前一行的哈希。结果为 `ok`、`refused`（附带原因）或 `reveal_granted`。

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

日志位于用户的 Rediacc 配置目录中，只有该用户可读，达到 10 MB 时会轮转。对于使用加密配置存储的组织，服务器会为每个组织的每一天再保存一条链。

## 读取日志

1. 列出最近的条目：`rdc config audit log --since 24h`。
2. 按路径缩小范围：`rdc config audit log --path '/credentials/*'`。
3. 只显示代理的操作：`rdc config audit log --actor agent`。
4. 实时跟踪新条目：`rdc config audit tail`（按 Ctrl+C 停止）。

## 验证链

运行 `rdc config audit verify`。它会报告链在 N 条记录中完好无损，或者指出文件被编辑或损坏的第一行。

## 日志从不包含的内容

- 明文的密钥值、口令、令牌和 SSH 密钥。
- 失败的 `--current` 检查中的旧值和新值。只会出现 8 个字符的摘要前缀。

## 相关内容

- [AI 代理安全](/zh/docs/ai-agents-safety)
- [密钥、脱敏与分叉](/zh/docs/ai-agents-safety-secrets)
- [安全模型](/zh/docs/security-model)
