---
title: "安装"
description: "在 Linux、macOS 和 Windows 上安装、更新和回滚 rdc CLI。"
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: zh
sourceHash: "9f70969f6bd1600f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 安装

`rdc` 是唯一需要手动安装的工具，它运行在工作站上。服务器上的 Rediacc 代理由 `rdc machine setup` 安装。请从下面选择一种安装方式，然后用 `rdc --version` 验证。

## 安装脚本

Linux 和 macOS：

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

二进制文件会安装到 `$HOME/.local/bin`。如果该目录不在 `PATH` 中，请在 shell 配置文件中添加。

Windows PowerShell：

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

二进制文件会安装到 `%LOCALAPPDATA%\rediacc\bin`，安装程序会询问是否把它添加到 `PATH`。

## 包管理器

所有仓库都位于 `releases.rediacc.com/<format>/<channel>/` 之下。若要使用 edge 渠道，请把 `stable` 替换为 `edge`。

**APT（Debian、Ubuntu）**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF（Fedora、RHEL 兼容发行版）**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper（openSUSE Leap 16.0+）**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK（Alpine）**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman（Arch）**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** 需要 Node.js 24.15 或更高版本：

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

这些包管理器只安装 CLI。支持的服务器操作系统列在[要求](/zh/docs/requirements)中；Rocky 和 Alma 10 可以运行 CLI，但不能作为服务器。

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

标签：`:stable`（同时也是 `:latest`）、`:edge`，以及用于固定不变版本的 `:<version>`。

## 更新与回滚

| 任务 | 命令 |
|------|---------|
| 更新 | `rdc update` |
| 只检查不安装 | `rdc update --check-only` |
| 显示版本、渠道和状态 | `rdc update --status` |
| 回到上一个版本 | `rdc update --rollback` |

## 发布渠道

`stable` 在某个版本于 `edge` 上运行七天之后才会收到它；`edge` 会收到合并到 main 的每一次变更。预览构建使用 `pr-N` 渠道。渠道同样适用于安装脚本、包仓库、Docker 标签和 `rdc update`。各自的取舍见[发布渠道](/zh/docs/release-channels)。

安装脚本默认使用 `edge`，或者使用现有配置中已保存的渠道。若要选择其他渠道，请在运行脚本的 shell 上设置变量：

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

从拉取请求预览站点安装的 CLI 会自动配置为该预览：更新和账户命令会跟随 `pr-N` 渠道和服务器。

## 远程二进制更新

更改机器的命令，例如部署、备份和 `rdc machine setup`，会先在机器上安装匹配的 Rediacc 代理。更新不会中断流量：路由会继续使用最后一次配置提供服务，现有连接不受影响，应用容器也不会被触动。只读命令从不替换代理，版本不一致时会打印警告。

用 `--skip-router-restart` 或 `REDIACC_SKIP_ROUTER_RESTART=1` 可以跳过更新后的代理路由刷新。

## 使用数据

只有在有人同意之后，`rdc` 才会发送使用数据，例如运行了哪条命令、用时多久以及是否失败。它会在 `rdc auth login` 或 `rdc config init` 期间在终端中询问一次。[遥测政策](/zh/telemetry-policy)列出了全部内容。答复可以随时更改：

| 任务 | 命令 |
|------|---------|
| 拒绝 | `rdc telemetry off` |
| 再次查看问题并回答 | `rdc telemetry on` |
| 显示开启或关闭及其原因 | `rdc telemetry status` |

答复适用于同一用户账户的每个配置和每条 `rdc` 命令。它只保存在设备上，从不同步。没有答复或答复无法读取时视为拒绝：此时 `rdc` 不会为使用数据建立任何连接。脚本、CI 作业或 AI 代理从不会被询问，`rdc telemetry on` 也会拒绝它们。即使已经同意，环境变量 `REDIACC_TELEMETRY_DISABLED=1` 和 `CI` 仍会使使用数据保持关闭。

只有当组织所有者在门户的组织设置中允许后，服务器上的 Rediacc 代理才会发送使用数据。由 `rdc` 启动代理时，设备上的答复也必须是同意。在同一页面还可以关闭组织内所有计算机的使用数据，以及托管控制台的统计。

设备上的开关不影响：

- 其他人、其他用户账户和其他设备。它们各有自己的答复。
- 在托管控制台中或通过代理服务器运行的命令。遥测政策说明了那里记录的内容。
- 已在运行的工作。机器上的作业保留其启动时的设置，正在运行的命令仍可能发送其最后一份性能分析数据。

机器上的定时备份和其他定时器在没有 `rdc` 的情况下运行，不发送使用数据。

## 禁止提供的国家/地区

欧盟法律禁止在俄罗斯、白俄罗斯和朝鲜提供本软件。检查依据当时网络地址所在的国家/地区。不会询问任何人的国籍，也不会查找 VPN 或 Tor。

| 地区 | 下载和更新 | 新账户 | 免费许可证 | 付费订单 |
|------|------|------|------|------|
| 俄罗斯、白俄罗斯、朝鲜 | 否 | 否 | 否 | 否 |
| 伊朗、叙利亚、古巴、乌克兰被占领地区 | 是 | 是 | 是 | 否 |

禁止提供时会返回 HTTP 状态 451 和一段简短说明。文档和公开源代码在任何地方都保持开放。

对于前往俄罗斯、白俄罗斯或朝鲜旅行的客户：

- 正在运行的应用会继续运行。已安装的许可证在其自身到期日之前仍然有效，位于其他国家/地区的服务器照常续期。
- 可以登录现有账户。
- `rdc update` 以及新的或续期的许可证会被拒绝，并显示说明原因的消息。

如果被误拒，例如由于网络地址有误，请写信至 contact@rediacc.com。

## 相关内容

- [要求](/zh/docs/requirements)
- [快速开始](/zh/docs/quick-start)
- [发布渠道](/zh/docs/release-channels)
- [工具](/zh/docs/tools)
