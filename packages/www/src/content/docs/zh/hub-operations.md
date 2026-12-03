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
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

日志在检查点和恢复之间持续写入。用 `logrotate` 限制其大小：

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

在长期运行的主机上，每用户的 data-root 会不断累积。先预览，再移除那些守护进程已不存在且早于阈值（默认 30 天）的 data-root：

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

若要每天运行，请用 systemd 定时器（`OnCalendar=daily`、`Persistent=true`）安排该命令，其服务运行第二条命令。

## 停止用户的环境

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## 相关内容

- [Hub](/zh/docs/hub)
- [Hub 配置](/zh/docs/hub-configuration)
- [Hub OAuth](/zh/docs/hub-oauth)
- [备份与恢复](/zh/docs/backup-restore)
