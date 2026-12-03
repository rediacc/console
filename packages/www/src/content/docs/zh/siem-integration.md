---
title: SIEM 集成
description: 把 Rediacc 审计事件路由到 Splunk、OpenSearch、Sentinel 或任何兼容 OpenTelemetry 的 SIEM，并在门户中读取同样的事件。
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: zh
sourceHash: "1c4f84349bd88ca4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM 集成

每个账户级事件（登录、配置存储、许可证）和每个机器级 CLI 操作（`cli.repo.up`、`cli.repo.fork`、`cli.backup.push`、`cli.term.session`）都会存入账户服务器的审计日志，同时也会作为 OpenTelemetry 日志记录发出。指向账户服务器的 OpenTelemetry Collector 会把这些记录转发到 Splunk、OpenSearch、Microsoft Sentinel、AWS CloudWatch 或任何其他 SIEM。

收集器的参考部署位于公共仓库的 [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector) 中。

## 记录属性

事件类型是一份封闭的列表，增加一个需要经过 CI 把关的代码更改，所以规则编写者可以依赖这套词汇。

| 属性 | 含义 |
|---|---|
| `event.domain` | 始终为 `rediacc.audit`；按它过滤即可忽略其他日志 |
| `event.name` | 事件类型，例如 `cli.repo.up` |
| `event.source` | `cli`、`api`、`system` 等 |
| `enduser.id` | 发起操作的用户 |
| `organization.id`、`team.id` | 组织和团队范围 |
| `audit.data.*` | 展平后的操作详情 |

## 设置管道

1. 部署收集器：

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   它监听 `:4318`（基于 HTTP 的 OTLP），默认会把记录打印到自己的输出中，这有助于先检查管道。

2. 用环境变量把账户服务器指向它，然后重启服务器。本地部署服务器在其进程环境中设置它。

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. 在 `config.yaml` 中，取消注释一个导出器，并在 `logs` 管道中用它取代 `debug`，然后重启收集器。该文件带有 OpenSearch、Splunk HEC、AWS CloudWatch Logs 和 Microsoft Sentinel（通过 Azure Monitor 导出器）的示例。任何接受日志的 [contrib 导出器](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter)同样可用。

密码、令牌和密钥等敏感键会在导出之前由收集器脱敏。

## 检测规则

事件适合 [Sigma](https://sigmahq.io) 规则，`sigma-cli` 会把它们转换为各个 SIEM 的原生查询。下面这条规则匹配失败的仓库分叉：

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## 可靠性

发送采用发出即忘的方式。收集器宕机绝不会阻塞或使 Rediacc 请求失败，每个事件也仍然保存在审计日志中。收集器中的批处理和重试可以应对短暂的中断。

## 合规

审计管道是访问日志和监控控制措施的输入，例如 GDPR 第 30 条、SOC 2 CC6.1 和 CC7.2、PCI DSS 要求 10 以及 NIS2 第 21 条。事件时间线、计时和分阶段的报告是单独的功能（[事件响应](/zh/docs/incident-response)）。

## 控制台审计

**/account/console/audit** 是门户内针对所有者和管理员的视图，显示通过 Web 控制台执行的操作。它回答谁运行了什么，是接入 SIEM 之前最快的检查方式。

1. 阅读记录：命令运行、配置和策略的保存、提升验证和显示明文，最新的在前，包含时间、类型、操作者、目标和详情。代理和支持人员的操作者会被标出。
2. 按事件类型或操作者用户 ID 筛选，并选择 **Load more** 查看更早的记录。
3. 检查哈希链。每一天都会显示完好、已损坏或尚未压缩，无法读取的记录会被计数。

使用没有审计功能的套餐的组织，会看到每日记录数的预览以及指向订阅页面的链接。

## 相关内容

- [监控](/zh/docs/monitoring)
- [取证](/zh/docs/forensics)
- [安全模型](/zh/docs/security-model)
