---
title: "每种操作需要什么"
description: "哪些仓库操作需要有效的许可证，订阅结束后什么仍然可用，以及许可失败如何恢复。"
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: zh
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# 每种操作需要什么

仓库许可证把一个仓库绑定到一台机器和一个订阅。操作会在四个级别之一被检查，级别决定了过期的许可证或失效的订阅会阻止什么。

| 级别 | 操作 | 是否检查过期 |
|---|---|---|
| 置备 | `repo create`、`repo fork`、`repo commit` | 是，并且会先签发许可证 |
| 完整 | `repo resize`、`repo expand`、`repo merge`、`repo promote`、`repo push`、`repo pull`、`repo migrate`、计划备份 | 是 |
| 运行 | `repo up`、`repo up --all`、`repo exec`、重启时的自动启动 | 否 |
| 无 | `repo down`、`repo delete`、列出和只读命令 | 不需要许可证 |

签名、机器绑定和仓库绑定在每个级别都会被强制执行。只有时间窗口在运行级别被放宽，所以过期的许可证绝不会阻止仓库运行或关闭。

超出方案上限的机器不接受新工作；正在运行的内容继续运行。参见[机器与集群](/zh/docs/subscription-licensing-slots)。

## 订阅结束之后

运行中的仓库会继续工作。其余所有内容适用两条规则：

- **需要账户服务器的操作**会立即停止，因为服务器拒绝签名：`create`、`fork` 以及任何刷新或续期。
- **只需要有效的已安装许可证的操作**会继续，直到它彻底过期：`resize`、`expand` 和备份传输。仓库的许可证在订阅结束日期之后 60 天彻底过期。分叉的许可证最多持续 7 天，所以大量使用分叉的机器要依靠[自我续期](/zh/docs/subscription-licensing-renewal)。

因此，订阅失效会立即阻止机队的增长，并在 60 天之后阻止现有仓库的增长。

## 离线机器

验证在机器上进行，所以运行命令无需连接账户服务器。签名验证无法禁用。在 `resize` 或 `expand` 之前，必须先更换过期的许可证，可以从工作站更换，也可以由机器自行续期。

## 迁移虚拟机

机器 ID 由硬件标识符派生而来，当提供商迁移虚拟机时会发生变化。许可证自签发之日起 40 天内会被接受，即使机器 ID 已不再匹配。在此期间进行刷新会把它绑定到新的 ID。对于从未付费的组织，在免费提供的方案上，这一宽限期为 72 小时。在此期间，仓库继续运行，无需任何手动步骤；刷新之后，迁移后的机器在[机器数量](/zh/docs/subscription-licensing-slots)中计为同一台机器。用 `rdc machine status <machine> --system --licenses` 检查。

## 故障恢复

| 结果 | 行为 |
|---|---|
| `missing` | `rdc` 会在需要时授权、刷新许可证并重试一次。在刚分叉出来的数据存储中首次使用时这是正常的 |
| `expired` | `rdc` 会刷新许可证并重试一次 |
| `machine_mismatch` | 失败；请从当前机器重新签发 |
| `repository_mismatch` | 失败；用 `rdc plan refresh` 显式刷新许可证 |
| `identity_mismatch` | 失败；仓库与已安装的许可证不匹配，例如从另一个数据存储复制来的文件 |
| `invalid_signature`、`sequence_regression` | 作为完整性问题而失败 |
| `cert_expired` | 置备和完整级别的所有操作都会失败，而 `repo up` 和自动启动继续工作。请续期委托证书 |
| `cert_invalid` | 失败；请在修复被违反的限制之后重新签发证书 |

失败的情况不会消耗账户的刷新或签发调用次数。

## 相关内容

- [订阅与许可](/zh/docs/subscription-licensing)
- [许可链与委托](/zh/docs/license-chain)
- [仓库](/zh/docs/repositories)
