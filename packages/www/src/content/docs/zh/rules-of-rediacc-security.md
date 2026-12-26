---
title: "安全规则"
description: "Rediacc 仓库的加密、凭证、沙箱和主机安全策略。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: zh
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# 安全规则

仓库在静态时是加密的，并且相互隔离。其中有几项后果会影响应用和运维人员的工作方式，这里将它们汇集在一起。

## 加密与凭证

- 标准仓库**必须加密**，每个仓库都有自己的密钥。
- **凭证保存在 CLI 配置中**，默认配置是 `~/.config/rediacc/rediacc.json`。丢失配置就意味着失去对加密卷的访问，所以请备份它。
- **绝不要提交凭证。** 请使用 `env_file`、每个仓库的密钥（参见[仓库](/zh/docs/repositories-secrets)）以及在 `up()` 中生成的密钥。
- **隔离。** 每个仓库的 Docker 守护进程、网络和存储，与机器上的其他每个仓库都是分开的。

## 沙箱

AI 代理默认以仅分叉模式工作。每个仓库都有自己的 SSH 密钥，每个连接都在沙箱中：其他仓库不可读，对主目录的写入以仓库为单位，边界由内核强制执行。

`sudo` 在沙箱内会失败，并提示 `no new privileges flag is set`。这是有意为之：沙箱禁止提权，而仓库所有者在仓库内已经拥有所需的一切权限。请在沙箱之外运行需要特权的主机工作，或者通过 `rdc repo up` 部署的 Rediaccfile 中的 `up()` 运行。

## 主机安全策略

`rdc machine setup` 不会安装自定义的 SELinux 策略或 AppArmor 配置文件。在每个受支持的操作系统上，容器都在主机默认的策略下运行。需要在容器层获得更严格约束的主机，必须在部署之前自行配置。

| 操作系统 | 默认策略 |
|----|----------------|
| Ubuntu 24.04、openSUSE Leap 16.0 | AppArmor，带有标准的 Docker 容器配置文件 |
| Fedora 43、Oracle Linux 10 | SELinux enforcing，标准容器上下文；没有额外策略 |
| Debian 13 | 可使用 AppArmor，但并非对所有域强制执行；Docker 配置文件仍然适用 |

唯一的例外是标记为 `rediacc.checkpoint=true` 的容器，它在没有 AppArmor 约束的情况下运行（参见[实时迁移规则](/zh/docs/rules-of-rediacc-criu)）。如果设置因 SELinux 拒绝而失败，请参见[故障排除](/zh/docs/troubleshooting)。

## 相关内容

- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [要求](/zh/docs/requirements)
- [安全模型](/zh/docs/security-model)
