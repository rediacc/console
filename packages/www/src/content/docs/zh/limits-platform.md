---
title: 支持的系统与检查点限制
description: 支持的操作系统、内核要求以及检查点和恢复的限制。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: zh
sourceHash: "625953f7f6fd8c99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 支持的系统与检查点限制

远程机器必须运行下列经过 CI 测试的系统之一，且内核为 **6.1 或更高版本**。设置过程会拒绝更旧的内核，并给出明确的错误。该列表与[要求](/zh/docs/requirements)一致。

## 支持的操作系统

| 操作系统 | 最低版本 | 默认内核 |
|---|---|---|
| Ubuntu | 24.04 LTS（推荐） | 6.8 |
| Debian | 13（Trixie）；12 也可用 | 6.12（Debian 12 为 6.1） |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10（UEK） | UEK 7+ |

内核 6.1 带来了对大型数据存储很重要的 BTRFS 改进，也是隔离各仓库的网络隔离所必需的。不支持 Rocky Linux 10 和 RHEL 10，因为它们的原版内核不带 `btrfs` 模块。Oracle Linux 10 可以使用，因为其 Unbreakable Enterprise Kernel 保留了该模块。

这五个系统都提供 BTRFS、cgroups v2 和 eBPF cgroup 钩子。Landlock 是必需的：当沙箱检查没有报告其可用时，Rediacc 会拒绝仓库密钥 shell 和传输。其中四个系统默认启用 Landlock。Oracle Linux 10 需要把它添加到启动时的 `lsm=` 列表中。参见[要求](/zh/docs/requirements)。

## 检查点和恢复的限制

使用 CRIU 的实时迁移有这些约束：

- **需要选择启用。** 只有标记为 `rediacc.checkpoint=true` 的容器才会做检查点。数据库和无状态服务在恢复时重新启动。
- **内核。** 两台机器都需要 Linux 6.1 或更高版本。
- **主机网络。** 使用自定义网络配置的容器无法做检查点。
- **内存。** 检查点的大小与进程的常驻内存相当。缓存 4 GB 的进程会产生 4 GB 的检查点。
- **TCP 连接。** 活动的连接不会保留。恢复的进程会看到已关闭的套接字，必须重新连接。
- **同一机器上的实时分叉。** 在父仓库运行期间，`rdc repo fork <name> --tag <tag> --checkpoint` 之后再执行 `rdc repo up` 是可行的。恢复的进程会从父仓库的地址被重定向到分叉自己的地址，而恢复的 TCP 连接的第一次重用仍然会失败。

## 相关内容

- [要求](/zh/docs/requirements)
- [限制与配额](/zh/docs/limits)
