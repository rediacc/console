---
title: "工具"
description: "通过 SSH 同步文件、打开终端、隧道转发端口，并把 VS Code 连接到机器和仓库。"
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: zh
sourceHash: "968cd9b127ce6f47"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# 工具

以下命令涵盖了机器和仓库上的日常工作：`repo sync` 移动文件，`term` 打开 shell，`repo logs` 和 `repo exec` 访问容器，`vscode` 打开编辑器。它们都通过 SSH 运行。CLI 的自我更新见[安装](/zh/docs/installation)。

## 同步文件

`repo sync` 通过 SSH 使用 rsync。远程路径相对于仓库的挂载点。

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

上传时 `--local` 可以接受多个路径。`--remote` 和 `--remote-file` 互斥，`--remote-file` 只接受一个本地文件。

| 选项 | 描述 |
|--------|-------------|
| `--dry-run` | 预览更改而不传输 |
| `--mirror` | 删除目标位置多余的文件；仅限目录作为源 |
| `--verify` | 传输之后验证校验和 |
| `--exclude <patterns...>` | 跳过匹配的路径 |

## 打开终端

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

机器名称会打开服务器上的 shell。仓库名称会在仓库沙箱内打开 shell，其 `DOCKER_HOST` 指向仓库自己的守护进程，所以 `docker ps` 只列出它的容器。`-c` 运行一条命令后退出。

## 访问容器

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

两条命令都用 `-c` 指定容器。`repo logs` 还接受 `--lines <n>` 和 `--timestamps`。`repo exec` 接受 `-i` 以保持 stdin 打开（shell 需要它）和 `-u <user>`。

整台机器上的容器状态来自 `rdc machine status server-1 --containers`。

## 转发端口

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

隧道会打开一个可以访问容器的本地端口。不带 `--port` 时，命令会检测唯一运行中容器的端口。

## 使用 VS Code

安装 [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) 扩展，然后：

```bash
rdc vscode connect my-app
```

该命令会找到 VS Code，写入 SSH 配置，并在仓库路径处打开一个 Remote SSH 窗口。相关命令：

`rdc vscode list` 显示它创建的连接，`rdc vscode cleanup --all` 移除全部连接，`-c <name>` 移除其中一个，`rdc vscode check` 验证 VS Code 和扩展。

### 浏览器中的 VS Code

没有本地 VS Code 时，可以在仓库沙箱内提供编辑器服务，并在任何浏览器中打开它：

```bash
rdc vscode connect my-app --browser
```

编辑器服务器会在机器上安装一次，并运行在沙箱内，所以文件树和终端看到的恰好是仓库所看到的。SSH 隧道和每个会话的 URL 会打开浏览器。隧道关闭之后服务器继续运行，所以重新连接会复用它。用 `rdc vscode serve status my-app` 和 `rdc vscode serve stop my-app` 管理它。

| 选项 | 描述 |
|--------|-------------|
| `--no-open` | 打印 URL，而不是打开浏览器 |
| `--url-only` | 为脚本打印一行 URL 并保持隧道 |
| `--server-provider <id>` | `openvscode`（默认）或 `code-server` |
| `--server-archive <file>` | 从机器上已有的压缩包安装，无需互联网 |

## 相关内容

- [仓库](/zh/docs/repositories)
- [CLI 与服务器代理](/zh/docs/cli-and-server-agent)
- [速查表](/zh/docs/rdc-cheat-sheet)
- [故障排除](/zh/docs/troubleshooting)
