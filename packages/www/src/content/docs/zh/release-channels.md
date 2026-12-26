---
title: "发布渠道"
description: "Edge 和 Stable 有何不同，以及应该运行哪个渠道。"
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: zh
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc 通过两个渠道发布 CLI 更新：**Stable** 和 **Edge**。两者连接的是同一个产品，所以无论使用哪个渠道，账户、方案及其限制都完全相同。渠道的区别只在于某个版本多快到达安装。

## 比较渠道

| | Stable | Edge |
|---|---|---|
| **部署节奏** | 在 Edge 上经过 7 天考察之后 | 每次合并到 main |
| **适合** | 生产和付费工作负载 | 抢先体验和评估 |
| **取舍** | 最新功能最多晚 7 天到达 | 代码更新，但经过的测试更少 |
| **方案、限制、账户和数据** | 相同 | 相同 |

Edge 是默认渠道：除非选择了渠道，或配置中已保存了渠道，否则安装脚本和 `rdc update` 都使用它。生产和付费工作负载应选择 Stable。关键的热修复可以不经考察期直接发布到 Stable。

## 提升如何进行

1. 每次合并到 main 都会立即发布到 Edge。
2. 在 Edge 上运行 7 天之后，该版本会被提升到 Stable。
3. 关键的热修复可以同时发布到两个渠道。

因此 Stable 最多落后 Edge 7 天，考察期会在回归问题到达 Stable 之前将其发现。

## 一个产品，两个渠道

无论运行哪个渠道，账户都位于其数据区域（`eu.rediacc.cloud`、`us.rediacc.cloud` 或 `asia.rediacc.cloud`）。切换渠道从不会触及账户、其数据或其订阅。参见[数据区域](/zh/docs/data-regions)。

## 切换渠道

CLI 使用安装时选择的渠道。各渠道的安装命令、包管理器设置和 Docker 标签见[安装](/zh/docs/installation)。若要切换已安装的 CLI：

```bash
rdc update --channel edge
rdc update --channel stable
```

## 版本策略

部署的 root 管理员在 **/account/admin/version-policy** 设置服务接受的最旧客户端版本，这样无需等待每个安装都更新，就可以淘汰某个版本。每种客户端类型（CLI、桌面和 Web）各有一行。

1. **为以下类型添加策略：**旁带有客户端类型名称的**添加**按钮，会为尚无行的类型打开一个新行。
2. **Edit** 设置 **Min Version**（低于它时服务会拒绝该客户端）和 **Warn Version**（低于它时会提示客户端更新）。
3. **保存**（新行中为**添加**）会连同时间和做出更改的管理员一起记录这次更改。

## 相关内容

- [安装](/zh/docs/installation)
- [数据区域](/zh/docs/data-regions)
