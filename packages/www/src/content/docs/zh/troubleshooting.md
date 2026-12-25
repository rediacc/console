---
title: "故障排除"
description: "常见的 SSH、设置、仓库、服务、Docker 和终端问题的解决办法，以及如何联系支持。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: zh
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# 故障排除

大多数问题会出现在少数几个地方：SSH 连接、机器设置、仓库的服务或其 Docker 守护进程。请先运行 `rdc doctor`，它会检查 CLI、Rediacc 代理、Docker 和当前配置，并以 `0`、`1`（警告）或 `2`（错误）退出。

## SSH 连接失败

1. 用 `rdc term connect server-1 -c "hostname"` 测试连接。它会一步验证 DNS、SSH 端口和密钥认证。
2. 用 `rdc machine list` 确认地址、用户和端口。
3. 用 `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` 手动连接，以区分是 CLI 问题还是网络问题。
4. 用 `rdc machine scan-keys server-1` 刷新主机密钥。

## 主机密钥不匹配

重新安装的服务器或更改过的 SSH 密钥会产生“host key verification failed”。获取新的密钥，这会更新配置：

```bash
rdc machine scan-keys server-1
```

## 机器设置失败

- SSH 用户需要无需密码的 `sudo`。
- 服务器需要有可用的磁盘空间。
- 带 `--debug` 重新运行以获得详细输出：`rdc machine setup server-1 --debug`。

与发行版相关的原因（SELinux、AppArmor、包管理器、缺少内核模块）见[故障排除：发行版](/zh/docs/troubleshooting-distributions)。

## 仓库创建失败

- 确认机器设置已完成，使数据存储存在。
- 检查可用的磁盘空间。
- 如果缺少 Rediacc 代理，请再次运行设置以重新安装它。

## 服务无法启动

1. 检查 Rediaccfile 是否是有效的 Bash。
2. 检查它调用的是 `renet compose --`，而不是 `docker compose`（[服务](/zh/docs/services)）。
3. 检查镜像是否可以拉取，例如在 `up()` 中使用 `renet compose -- pull`。
4. 阅读容器日志：

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## 权限被拒绝

- 仓库操作通过服务器上的 `sudo` 运行，所以必须允许 SSH 用户使用它。
- 检查数据存储目录的权限。

## Docker 问题

容器位于主机的 Docker 而不是仓库的 Docker 上、`docker run` 内部没有网络，以及 Rediacc 代理升级之后守护进程失败，这些情况见[故障排除：Docker](/zh/docs/troubleshooting-docker)。

## VS Code 权限错误

`rdc vscode connect` 上出现 `scp: ... Permission denied` 之类的错误，源于较旧的 Rediacc 代理版本上的会话留下的文件。当前版本会在连接时修复所有权。如果错误仍然存在，请[重启仓库守护进程](/zh/docs/troubleshooting-docker)，然后再次连接。

## 终端无法打开

- 用 `rdc term connect server-1 -c "ls -la"` 内联运行命令。
- 添加 `--external` 可强制使用单独的终端窗口。
- 在 Linux 上，请安装 `gnome-terminal`、`xterm` 或其他终端模拟器。

## 联系支持

当这些办法无效时，门户中的“支持”页面（`/account/support`）会向 Rediacc 团队发送消息。预计会在 48 小时内回复。

1. 运行 `rdc doctor` 并保留其输出。
2. 选择主题：General Inquiry、Technical Support、Partnership、Disaster Recovery 或 Other。
3. 描述问题，包括命令、错误文本和涉及的机器。
4. 选择 **Send Message**。

## 相关内容

- [监控](/zh/docs/monitoring)
- [故障排除：Docker](/zh/docs/troubleshooting-docker)
- [服务](/zh/docs/services)
- [要求](/zh/docs/requirements)
