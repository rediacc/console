---
title: JSON 输出参考
description: rdc JSON 输出信封、错误字段、下一步操作提示和试运行输出的参考。
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: zh
sourceHash: "5875edb26f7dbcfc"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

每个 `rdc` 命令都可以把结果输出为一个 JSON 信封，这样脚本或 AI 代理解析的是固定结构，而不是文本。当 `rdc` 在没有终端的情况下运行（通过管道、在子 shell 中或由代理拉起）时，输出会自动切换为 JSON。添加 `--output json`（或 `-o json`）可强制使用 JSON。

## 信封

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

| 字段 | 类型 | 描述 |
|-------|------|-------------|
| `success` | boolean | 命令是否完成 |
| `command` | string | 完整的命令路径，例如 `repo up` |
| `data` | object、array 或 null | 成功时的负载，出错时为 `null` |
| `errors` | array 或 null | 失败时的错误对象，成功时为 `null` |
| `warnings` | string[] | 非致命警告 |
| `metrics` | object | 执行元数据，例如 `duration_ms` |

要减少 token 用量，可以用 `--fields` 把负载限制在选定的键上：

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## 错误

失败的命令会返回 `success: false`、`data: null` 以及一个或多个错误对象。

| 字段 | 类型 | 描述 |
|-------|------|-------------|
| `code` | string | 稳定的机器可读代码，例如 `NOT_FOUND` |
| `message` | string | 供人阅读的描述 |
| `retryable` | boolean | 重试时同一命令是否可能成功 |
| `guidance` | string | 自由文本提示（旧字段，建议使用 `next`） |
| `next` | object | 结构化的下一步操作提示，仅在有明确恢复办法的错误中出现 |

只有 `NETWORK_ERROR`、`RATE_LIMITED` 和 `API_ERROR` 可以重试。认证、未找到和参数无效的错误需要先修复。

### 结构化的下一步操作提示

对于 `PRECONDITION_MISMATCH` 之类的错误，`next` 会列出应提供给用户的确切命令。代理会原样转述 `next.options[].run`，绝不自行编造命令。

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` 是一行决策说明，`next.options[]` 列出各个备选方案，每个选项都有一个 `description` 和一条 `run` 命令。

### 失败提示与反馈

命令失败后（除用法错误之外的任何非零退出），`rdc` 会向 stderr 打印 `Unexpected? rdc feedback report --last`。在 JSON 输出中，同样的指引会加入 `next.options[]`。用法错误以及失败的 `rdc feedback` 命令不会显示该提示。设置 `REDIACC_FEEDBACK_HINT=0` 可以关闭它。

`rdc feedback report` 会如实打印将要发送的内容。在传入 `--yes` 或有人确认之前，不会发送任何内容。

## 试运行

以下命令接受 `--dry-run`，并在 `data` 中用 `"dryRun": true` 报告将会发生什么：`repo up`、`repo down`、`repo delete`、`repo sync upload` 和 `repo sync download`。其他接受它的命令可在 `rdc <command> --help` 中查看。

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## 解析信封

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

## 相关内容

- [AI 代理安全](/zh/docs/ai-agents-safety)
- [AGENTS.md 模板](/zh/docs/agents-md-template)
- [MCP 服务器设置](/zh/docs/ai-agents-mcp)
