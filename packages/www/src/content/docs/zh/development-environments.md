---
title: 几秒钟启动的开发环境
description: 在几秒钟内把生产仓库分叉成隔离的一次性开发环境，数据和服务与生产完全一致。
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: zh
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 几秒钟启动的开发环境

预发布环境会因为手动更改、版本不匹配和数据陈旧而逐渐偏离生产。[分叉](/zh/docs/repositories)可以避免这一点：它是仓库的副本，与源仓库共享未改动的数据，所以环境能在几秒内从真实的数据和真实的服务定义启动，在产生差异之前几乎不占用额外的磁盘空间。

> 本页描述的是一种使用场景，而不是客户案例研究。

## 分叉给开发者带来什么

- **与生产一致。** 分叉包含分叉那一刻父仓库的文件、数据库和 compose 定义。
- **速度。** 分叉 1 GB 和 100 GB 的仓库所需时间大致相同。`--up` 会在同一步中挂载并启动服务。
- **隔离。** 分叉有自己的 Docker 守护进程和自己的私有地址。在其中的工作不会触及父仓库。
- **低成本。** 共享的块只存储一次，所以只有更改才占用空间。
- **安全的凭证。** [仓库密钥](/zh/docs/repositories-secrets)不会复制到分叉，所以开发副本无法以生产主体的身份访问外部服务。

写入仓库内文件中的凭证会随数据一起被复制。参见 [Rediacc 不隔离的内容](/zh/docs/ai-agents-safety#what-rediacc-does-not-isolate)。

## 创建与丢弃环境

1. 分叉仓库并启动它：

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. 阅读输出中的代理路由，或运行 `rdc machine status server-1 --containers`。分叉的路由位于父仓库的子域名之下，例如 `api-fork-feature-x.my-app.server-1.example.com`。
3. 在分叉中工作。`rdc repo diff my-app:feature-x` 会显示哪些文件发生了变化。
4. 完成后将其移除：

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

由于 `rdc` 是命令行工具，同样的命令也可以在脚本或 CI 任务中运行。当下一步不需要服务就绪时，给 `--up` 加上 `--no-wait`。

## 保留值得保留的状态

被证明有用的分叉可以冻结成一个命名的提交，之后再次检出。参见[类 Git 的分支](/zh/docs/repo-branching)。

## 相关内容

- [仓库](/zh/docs/repositories)
- [类 Git 的分支](/zh/docs/repo-branching)
- [rdc repo diff](/zh/docs/repo-diff)
- [时光回溯恢复](/zh/docs/time-travel-recovery)
- [零风险升级](/zh/docs/risk-free-upgrades)
