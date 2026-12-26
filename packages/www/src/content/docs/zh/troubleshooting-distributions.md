---
title: "故障排除：发行版"
description: "修复受支持的服务器操作系统上的 SELinux 和 AppArmor 拒绝、包管理器错误以及缺少内核模块的问题。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: zh
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 故障排除：发行版

受支持的服务器操作系统是 Ubuntu 24.04、Debian 13、Fedora 43、openSUSE Leap 16.0 和 Oracle Linux 10（[要求](/zh/docs/requirements)）。它们在安全策略和包管理器方面有所不同。大多数设置无需更改就能工作；下面的情况涵盖了例外。

## SELinux 拒绝

Fedora 43 和 Oracle Linux 10 以 enforcing 模式运行 SELinux。设置不会安装自定义策略。当设置因访问被拒绝而失败时，请在审计日志中查找：

```bash
sudo ausearch -m AVC -ts recent | head -40
```

如果拒绝指向某个文件路径，请用 `restorecon -v /path` 重新标记，而不是禁用 SELinux。若要暂时排除或确认 SELinux 的影响，运行 `sudo setenforce 0`，在重新标记生效之后再运行 `sudo setenforce 1`。

## AppArmor 拒绝

Ubuntu 24.04 和 openSUSE Leap 16.0 运行 AppArmor。当某个容器被阻止时，查找拒绝记录：

```bash
dmesg | grep -i apparmor
sudo aa-status
```

被 AppArmor 配置文件阻止的服务，可以在其 compose 文件中写明 `security_opt: [apparmor=unconfined]`。这样它将在没有这层保护的情况下运行，所以只有在别无他法时才这样做。参见 [Rediacc 规则](/zh/docs/rules-of-rediacc)。

## 包管理器错误

| 操作系统 | 错误 | 解决办法 |
|---|---|---|
| Ubuntu、Debian | `File has unexpected size ... Mirror sync in progress?` | 缓存暂时落后。约 15 秒后重试 `apt-get update` |
| Fedora、Oracle Linux | `nothing provides rediacc-cli` | 仓库元数据过期。运行 `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | 运行一次 `sudo zypper refresh rediacc` |

## 缺少某个内核模块

在 RHEL 10、Rocky Linux 10 和 AlmaLinux 10 上，`rdc machine setup` 会停止，并显示包含 `failed to load` 和 `module` 的消息。缺少 Rediacc 存储所需的某个内核模块。

RHEL 10 的原版内核不带这个模块，这是发行版的决定，而不是 Rediacc 的过错。请改用 Oracle Linux 10：其默认的 Unbreakable Enterprise Kernel 包含该模块。参见[要求](/zh/docs/requirements)。

## 相关内容

- [故障排除](/zh/docs/troubleshooting)
- [要求](/zh/docs/requirements)
