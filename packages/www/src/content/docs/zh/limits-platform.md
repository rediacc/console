---
title: 支持的系统与检查点限制
description: "支持的操作系统和内核要求。"
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: zh
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 支持的系统与检查点限制

远程机器必须运行下列经过 CI 测试的系统之一，且内核为 **6.1 或更高版本**。设置过程会拒绝更旧的内核，并给出明确的错误。该列表与[要求](/zh/docs/requirements)一致。

## 支持的操作系统

| 操作系统 | 最低版本 | 默认内核 |
|---|---|---|
| Ubuntu | 24.04 LTS（推荐） | 6.8 |
| Debian | 13（Trixie） | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10（UEK） | UEK 7+ |

内核 6.1 带来了对大型数据存储很重要的存储改进，也是隔离各仓库的网络隔离所必需的。不支持 Rocky Linux 10 和 RHEL 10，因为它们的原版内核缺少 Rediacc 所需的一个存储模块。Oracle Linux 10 可以使用，因为其 Unbreakable Enterprise Kernel 包含该模块。

这五个系统都提供 Rediacc 所需的内核功能，包括 cgroups v2。Landlock 是必需的：当沙箱检查没有报告其可用时，Rediacc 会拒绝仓库密钥 shell 和传输。其中四个系统默认启用 Landlock。Oracle Linux 10 需要把它添加到启动时的 `lsm=` 列表中。参见[要求](/zh/docs/requirements)。

## 检查点和恢复的限制

此版本不接受 `--checkpoint`。应用从其磁盘启动。该选项此前需要什么，请参见[实时迁移规则](/zh/docs/rules-of-rediacc-criu)。

## 相关内容

- [要求](/zh/docs/requirements)
- [限制与配额](/zh/docs/limits)
