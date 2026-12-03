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
sourceHash: "eb7deb7b51ab8f8d"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 安装

`rdc` 是唯一需要手动安装的工具，它运行在工作站上。服务器端的二进制文件 `renet` 由 `rdc machine setup` 上传。请从下面选择一种安装方式，然后用 `rdc --version` 验证。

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

更改机器的命令，例如部署、备份和 `rdc machine setup`，会先在机器上安装匹配的 `renet`。二进制文件发生变化时，路由服务器会在一到两秒内重启。路由会继续使用最后一次配置提供服务，现有连接不受影响，应用容器也不会被触动。只读命令从不替换二进制文件，版本不一致时会打印警告。

用 `--skip-router-restart` 或 `REDIACC_SKIP_ROUTER_RESTART=1` 可以跳过重启。

## 相关内容

- [要求](/zh/docs/requirements)
- [快速开始](/zh/docs/quick-start)
- [发布渠道](/zh/docs/release-channels)
- [工具](/zh/docs/tools)
