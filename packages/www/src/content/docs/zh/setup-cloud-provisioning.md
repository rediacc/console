---
title: "云置备"
description: "从 rdc CLI 在云提供商处创建和销毁服务器，并包含设置和代理配置。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: zh
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# 云置备

无需手动创建服务器，只需注册一次云提供商，就可以让 `rdc machine provision` 创建虚拟机、注册它并完成设置。置备通过 [OpenTofu](https://opentofu.org/) 运行，工作站上必须已安装它。

## 准备

1. 从 [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/) 安装 OpenTofu。
2. 把 SSH 密钥注册到配置中，使新服务器信任它：

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. 把提供商的 API 令牌导出到环境变量中。令牌从不通过命令行传递。

## 添加提供商

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| 选项 | 描述 |
|--------|-------------|
| `--provider <source>` | 已知的提供商，例如 `linode/linode` 或 `hetznercloud/hcloud`。只有少数经过测试。AWS、Azure 和 Google Cloud 的设置尚未测试 |
| `--source <source>` | 自定义提供商的 OpenTofu 来源，配合 `--resource`、`--ipv4-output` 和 `--ssh-key-attr` 来映射 |
| `--token-env <var>` | 保存 API 令牌的环境变量 |
| `--region <region>`、`--type <type>`、`--image <image>` | 新机器的默认值 |
| `--ssh-user <user>` | SSH 用户，默认为 `root` |

`--provider` 和 `--source` 二者必须提供其一。`rdc provider list` 显示已注册的提供商，`rdc provider remove <name>` 删除一个。

## 置备机器

```bash
rdc machine provision prod-2 --provider my-linode
```

该命令会：

1. 创建虚拟机。
2. 等待 SSH 可用。
3. 在配置中注册该机器。
4. 安装 Rediacc 代理及其依赖。
5. 配置代理和 DNS，除非给出 `--base-domain`，否则基础域名取自同级机器。

`--region`、`--type` 和 `--image` 会为单台机器覆盖提供商的默认值。`--no-infra` 会跳过代理和 DNS 步骤，`--debug` 会打印详细输出。

## 取消置备机器

```bash
rdc machine deprovision prod-2
```

该命令会销毁虚拟机并将其从配置中移除。除非给出 `--force`，否则它会要求确认，且只适用于用 `machine provision` 创建的机器。`--archive-repos` 会归档放置在该机器上的仓库的配置条目，凭证会被保留并可恢复。

该命令会先列出机器上的仓库。当其中某个仓库未被当前配置提及，或无法读取该列表时，命令会被拒绝，即使带有 `--force` 也是如此，因为另一个配置的仓库会因此丢失。已经不存在或不再响应的机器，用 `rdc machine remove prod-2` 从配置中移除，该命令不会销毁任何东西。如果服务器仍然存在，之后请在提供商处删除它。

## 相关内容

- [机器设置](/zh/docs/setup)，适用于手动创建的服务器
- [公共流量设置](/zh/docs/setup-infrastructure)，了解代理和 DNS 步骤
- [备份与恢复](/zh/docs/backup-restore)，在取消置备之前保护仓库
