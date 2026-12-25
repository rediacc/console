---
title: "CLI 与服务器代理"
description: "哪些在工作站上运行，哪些在服务器上运行，以及为什么日常工作只需要 rdc。"
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: zh
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# CLI 与服务器代理

Rediacc 由两个部分组成。`rdc` CLI 运行在工作站上，Rediacc 代理运行在每台服务器上。只有 `rdc` 需要手动安装。所有任务都从 `rdc` 发起。

| | rdc | Rediacc 代理 |
|---|-----|-------|
| **运行于** | 工作站 | 每台服务器 |
| **连接方式** | SSH | 接收来自 `rdc` 的工作 |
| **使用者** | 所有人 | 由 `rdc` 驱动，无需手动操作 |
| **安装方式** | 手动安装 | 由 `rdc` 安装并保持最新 |

> 日常工作完全在 `rdc` 中完成。

## 它们如何协同工作

每条 `rdc` 命令都在工作站上完成全部工作：

1. 读取本地配置（`~/.config/rediacc/rediacc.json`）
2. 通过 SSH 连接到服务器
3. 如果需要更新的版本，则更新服务器上的 Rediacc 代理
4. 在服务器上运行该操作
5. 将结果返回到终端

工作流程中不需要手动 SSH 会话，也不需要在服务器端执行安装步骤。

## 日常工作使用 `rdc`

所有常见任务都通过工作站上的 `rdc` 完成：

```bash
# 配置新服务器
rdc machine setup server-1

# 创建并启动仓库
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# 停止仓库
rdc repo down my-app

# 检查机器健康状态
rdc machine health server-1
```

完整操作流程请参阅[快速入门](/zh/docs/quick-start)。

如需服务器上的交互式 shell，可用 `rdc term connect server-1` 打开。少量直接在服务器上使用的命令（例如工作站无法连接时的紧急恢复）列在[服务器参考](/zh/docs/server-reference)中。这些命令需要 root 权限（`sudo`）。

## 实验性功能：`rdc ops`（本地虚拟机）

`rdc ops` 在工作站上管理本地 VM 集群：

```bash
rdc ops setup              # 安装前置条件（KVM 或 QEMU）
rdc ops up --basic         # 启动最小集群
rdc ops status             # 检查 VM 状态
rdc ops ssh --vm-id 1  # SSH 连接到 bridge VM
rdc ops ssh --vm-id 1 -c hostname  # 在 bridge VM 上执行命令
rdc ops down               # 销毁集群
```

> 通过本地适配器运行。

这些命令在本地运行，不通过 SSH。完整文档请参阅[实验性虚拟机](/zh/docs/experimental-vms)。

## Rediaccfile 说明

`Rediaccfile` 使用 Rediacc 代理的命令 `renet compose -- ...` 启动和停止其服务。Rediaccfile 函数在服务器上运行，代理已经安装在那里，因此同一个文件可以在每台机器上使用。

从工作站启动和停止工作负载请使用 `rdc repo up` 和 `rdc repo down`。
