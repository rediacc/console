---
title: "监控：修复"
description: "对机器和仓库健康发现应用安全修复，设置维护窗口，并修复 ACME 验证冲突。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: zh
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 监控：修复

`rdc machine health` 只负责报告。`rdc machine repair` 会对有安全修复办法的发现采取行动，然后重新检查机器。每个修复都会先确认其对应的发现仍然存在，所以第二次运行会报告没有需要处理的内容。

## 运行修复

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. 带 `--dry-run` 运行，列出将要执行的内容。
2. 不带它运行，应用默认允许的修复。
3. 阅读最后的重新检查结果。没有遗留问题时退出码为 `0`，仍有警告或仅限运维人员处理的事项时为 `1`，仍有错误或严重发现，或某个修复失败时为 `2`。修复从不会以 `3` 退出。

每个操作都会以标签 `rediacc-repair` 写入机器日志，并列在 `--output json` 的 `actions` 数组中。

## 修复类别

| 类别 | 行为 |
|---|---|
| `auto-safe` | 默认运行 |
| `auto-with-backup` | 仅在带 `--with-backup` 且快照成功之后运行；快照失败会取消修复 |
| `operator-only` | 从不运行。命令会打印需要手动运行的内容 |

任何会删除命名数据或花钱的操作都是 `operator-only`。

| 发现 | 修复 |
|---|---|
| `datastore.usage.high`、`repo.disk.high` | 先修剪，再清理已停止的容器、悬空的卷和未使用的镜像 |
| `container.unhealthy`、`container.restart-loop` | 重启容器 |
| 某个 Rediacc 服务仍在运行已被替换的版本（问题代码以 `.binary.replaced` 结尾） | 重启受影响的仓库服务（仅限维护窗口） |
| `cert.expiry.near` | 重启代理，使其重试续期 |
| `acme.challenge.cname-shared` | 添加 ACME 锚点记录（见下文） |
| `repo.health.warning`、`repo.health.error` | 运行仓库的 `repair()` |
| `repo.unmounted`、`service.failed`、`service.restart-loop`、`backup.*`、`license.*` | 以待运行命令的形式打印 |

没有修复办法的发现，例如 SMART 故障、温度、内存以及失败的备份验证，只会被报告。清理从不会触及 hub 用户的主目录。

## 维护窗口

有些修复只会在机器的维护窗口内运行，窗口以 UTC 的 `HH:MM-HH:MM` 书写（可以跨越午夜）。没有设置窗口的机器永远不会自行运行它们。

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` 可以手动运行仅限窗口的修复。

## 仓库修复

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

该命令会运行 Rediaccfile 声明的 `repair()` 函数（[服务](/zh/docs/services)），类别相同。没有声明的 `repair()` 属于 `operator-only`，只有在提示确认后或带 `--yes` 时才会运行。之后会再次检查健康状况，退出码取决于最终级别：`0` 表示正常或没有检查，`1` 表示警告，`2` 表示错误或修复失败。

## ACME 验证冲突

作为 CNAME 的通配符 DNS 记录会让每个 `_acme-challenge.<host>` 名称都跟随它，使证书续期发生冲突。修复会在每个冲突的名称处，使用代理的 Cloudflare 令牌添加一条值为 `rediacc-acme-anchor` 的 TXT 记录，然后重启代理。现有记录绝不会被更改。它也会在 `rdc machine infra push` 期间运行。

对于有意的委托，例如 `_acme-challenge.mail.example.com` 指向另一个区域，请把证书名称列入代理 `config.env` 中的 `ACME_DELEGATED_NAMES`。列出的名称不会被锚定，也不会被报告。没有可用的 Cloudflare 令牌时，委托会让该发现保持为 `operator-only`。当检查无法解析某个名称时，它会把 `acme.challenge.unknown` 作为警告报告。

## 相关内容

- [监控](/zh/docs/monitoring)
- [服务](/zh/docs/services)
- [仓库](/zh/docs/repositories)
