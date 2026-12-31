---
title: 面向 AI 代理的密钥、脱敏与分叉
description: --current 前置条件、脱敏占位符和每仓库密钥如何防止 AI 代理读取或替换凭证，以及分叉仍会继承什么。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: zh
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

敏感更改遵循 `passwd(1)` 规则：要更改密钥，必须证明知道当前的值。人和代理走同一道关卡，没有键盘绕过的办法。读取时密钥也会被脱敏，因此代理可以跟踪某个值，却看不到它。

## `--current` 前置条件

1. 调用方用 `--current -`，通过 stdin 传入当前的明文。
2. CLI 对其求哈希，并与已存储值的摘要比较。
3. 匹配则写入更改。不匹配则被拒绝，并记入审计。

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` 从 stdin 读取值，使其不会出现在 shell 历史和进程列表中。一次调用只读取一个值，因此要先移除旧值，然后用 `--current null` 表明当前没有值。对于每仓库密钥，这两条命令是 `rdc repo secret unset <repo> --key <KEY> --current -` 和 `rdc repo secret set <repo> --key <KEY> --value - --current ""`。

从未拿到旧值的代理无法通过这道关卡。这道关卡阻止了悄悄轮换，阻止了对明文的探测（摘要响应不含明文），也能拦下在生产 shell 中设置测试值的情况。

要在没有旧值的情况下轮换，由人工在交互式终端中运行 `rdc config field rotate --pointer <pointer> --new -`，或给 `rdc repo secret set` 传入 `--rotate-secret`。没有终端的代理和脚本仍然需要 `--current`。

要列出调用方必须视为敏感的字段，运行 `rdc config field list --sensitive --output json`。它会返回每个指针模板及其类型（`secret`、`credential`、`pii` 或 `identifier`）。

### 下一步操作提示

前置条件失败时，JSON 信封中会返回一个 `errors[].next` 对象。代理把 `next.options[].run` 原样转交给人工，而不是自己编造命令。轮换选项由人工运行，代理会被拒绝。字段结构见 [JSON 输出](/zh/docs/ai-agents-json-output#structured-next-action-hints)。

## 脱敏

`config show`、`config field get` 和 `config edit --dump --redacted` 等读取操作会为密钥字段返回占位符：

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 个字符的后缀是一个简短的摘要。它能区分两个值，且无法逆向还原。`--reveal` 只对交互式终端上的人工有效。代理会被拒绝，每一次授权或拒绝都会记入审计。

[Web 门户聊天](/zh/docs/ai-console)还会在模型读取之前，对工具输出中的密钥进行脱敏。脱敏器知道对话已经打开的密钥的确切值（类型为 `secret` 或 `credential` 的配置字段，以及已登记的仓库密钥），并会把这些值展开为常见写法；它还会对符合已知密钥模式的值进行脱敏，例如键值对、命令行参数和 URL 中的凭证。模型读到的是替换每个值的占位符。

第二道检查会扫描整个发出的提示词，查找已知的值。漏过第一道脱敏的值会在这里被替换，该事件记为 `secret_redacted_late`。

阅读聊天的人看到的仍是真实输出。每个被脱敏的值显示为一个标签，内容为“对 AI 隐藏：”，后面跟着该密钥的名称。点击标签即可在原位置显示该值。该值来自页面已经持有的输出副本，不会发起任何请求去获取。

聊天本身会说明这一限制：已知的密钥会对 AI 隐藏，但这并不保证所有密钥都被隐藏。脱敏器没有对应值或模式的密钥会以明文到达模型，因此应尽量不要把凭证放在文件和命令输出中（[每仓库密钥](/zh/docs/repositories-secrets)）。少于六个字符的密钥并不总是会被脱敏。

## Rediacc 不隔离的内容

分叉一开始就是父仓库的精确副本。分叉中的代码、数据和 `.env` 文件与父仓库完全相同。因此，仓库内第三方服务的长期凭证（支付密钥、云访问密钥）可以被在分叉中工作的代理读取，而第三方服务无法区分分叉和生产环境。

| 边界 | 责任方 |
|---|---|
| 仓库数据、访问范围、代理防护、审计日志、部署时的密钥注入 | Rediacc |
| 使用密钥的应用代码，以及烘焙进镜像的凭证 | 仓库开发者 |

内置的缓解措施是[每仓库密钥](/zh/docs/repositories-secrets)。它们与仓库磁盘分开存放，不会复制到分叉中，所以分叉启动时的密钥映射为空。同样的 `--current` 关卡也保护着它们。一个仓库中的 compose 文件不能引用另一个仓库的密钥。

还有两项做法可以补上剩余的缺口：

1. 不要把生产凭证放进仓库自己的文件。提交进镜像的 `.env`，或在 `up()` 期间写入卷的凭证，都会被复制到每个分叉。请把现有的凭证迁移到每仓库密钥中。
2. 在应用允许的情况下，限制分叉的出站网络。新分叉使用 `registry` 策略：分叉本身访问不到外部的任何地方，只有它的 Docker 守护进程会下载镜像。分叉本身仍可通过所在机器的域名服务器解析名称，而 `none` 会连这一点也禁止。`rdc repo policy set <fork> --egress` 可以把它收窄为 `none`，或放宽为一份主机列表（[分叉出站](/zh/docs/repositories-limits#fork-egress)）。

## 相关内容

- [AI 代理安全](/zh/docs/ai-agents-safety)
- [审计日志](/zh/docs/ai-agents-safety-audit)
- [加密配置存储](/zh/docs/config-storage)
