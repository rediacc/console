---
title: "Hub 运维"
description: "用仪表板和审计日志监控 Hub 环境，并清理被遗弃的每用户数据。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: zh
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub 运维

本页介绍运行中的 Hub 的日常任务：仪表板、审计日志，以及被遗弃用户数据的清理。安装方法见 [Hub](/zh/docs/hub)。

## 仪表板

每个用户在 Hub 域名的 `/_hub/dashboard` 都有一个仪表板。它显示运行中的环境及其状态和模板、指向每个路由的一键链接、空闲计时器，以及每个用户的磁盘用量、容器和镜像数量。统计数据大约每 30 秒刷新一次。

## 审计日志

用户在其专用守护进程上发起的每个容器或镜像事件（创建、启动、停止、销毁、终止、拉取、推送），都会以一行 JSON 追加到 `/var/log/rediacc/hub/<user>.log`：

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

容器被移除并创建新容器后，日志会接续写入。用 `logrotate` 限制其大小：

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## 清理被遗弃的数据

在长期运行的主机上，每用户的 data-root 会不断累积。先预览，再移除那些守护进程已不存在且早于阈值（默认 30 天）的 data-root。其中的镜像也会一并删除：

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

若要每天运行，请用主机的调度程序（例如 cron）安排第二条命令。`--max-age` 接受小时、天或周，例如 `12h`、`30d` 或 `2w`，但不接受 `0`。

## 停止用户的环境

[仪表板](#dashboard)上的每个环境都有一个 **Stop** 按钮。用户停止自己的环境。管理员可以看到所有环境，并可以停止其中任意一个。停止会结束正在运行的进程。工作区和主文件夹会保留，[临时模式](/zh/docs/hub-configuration#ephemeral-mode)除外。

要指定管理员，请在 `hub/.env` 中把 `HUB_ADMIN_USERS` 设置为他们的用户名，以逗号分隔，然后在机器上重启 Hub：

```bash
sudo systemctl restart rediacc-hub
```

重启不会停止环境，用户保持登录状态。

root 也可以在 Hub 所在的机器上直接操作，无需登录。当 Hub 监听的端口不是 7112 时，请添加 `--port <port>`：

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

在提供商处删除用户，要到下次登录时才生效。`signout` 会立即终止访问并关闭打开的终端，但环境会继续运行，直到执行 `stop` 或达到空闲超时。请先让用户退出登录，再停止环境，因为已登录用户的下一个请求会重新启动环境。

`HUB_ADMIN_USERS`、这三条命令以及以天或周为单位的 `--max-age`，需要高于 4.0.1 版本的 Rediacc 代理。`rdc machine setup <machine>` 会更新它。

## 相关内容

- [Hub](/zh/docs/hub)
- [Hub 配置](/zh/docs/hub-configuration)
- [Hub OAuth](/zh/docs/hub-oauth)
- [备份与恢复](/zh/docs/backup-restore)
