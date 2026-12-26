---
title: "自动启动与恢复"
description: "自动启动如何在开机时拉起仓库，定期协调器如何恢复之后宕机的仓库，以及如何检查恢复状态。"
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: zh
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 自动启动与恢复

启用了自动启动的仓库会在开机时自行启动。如果之后某个仓库宕机，定期协调器会把它恢复，无需提示，也无需手动重启。启用和停用自动启动的方法见[服务：开机自动启动](/zh/docs/services-autostart)。

## 自动启动如何工作

启用自动启动会把一个随机密钥文件添加为仓库加密卷的第二种解锁方式，使机器无需磁盘密钥即可挂载它。磁盘密钥仍然照常有效。开机时，`rediacc-autostart.service` 单元会挂载每个自动启动的仓库、启动其 Docker 守护进程，并运行 Rediaccfile 的 `up()` 钩子。关机时它会运行 `down()`、停止 Docker 并关闭各个卷。

> **安全提示：** 该密钥文件无需磁盘密钥即可打开仓库。任何拥有机器 root 权限的人都可以挂载自动启动的仓库。在对敏感仓库启用自动启动之前，请结合威胁模型权衡这一点。

在快速密钥文件解锁出现之前创建的仓库，每次挂载都要付出数秒的密钥派生开销。转换它们是机器上的运维任务，需要在仓库已卸载的状态下进行。

## 定期协调器

开机自动启动每次开机只运行一次，路由看门狗只会重启已挂载且 Docker 守护进程在运行的仓库内部的容器。其余情况由协调器负责。`rediacc-autostart-reconcile.timer` 单元大约每 3 分钟触发一次，并检查每个自动启动的仓库：

1. 卷是否已挂载？
2. 它的 Docker 守护进程是否在运行？
3. 它的服务是否已启动？

当某项检查失败时，协调器会使用密钥文件挂载卷、启动守护进程并运行 `up()`。状态健康的仓库、归某个运行中的[冷备份](/zh/docs/backup-restore-cold)所有的仓库，以及处于退避窗口内的仓库都会被跳过。

| 层级 | 处理对象 |
|-------|---------|
| 路由看门狗 | 健康仓库内部崩溃的容器 |
| 协调器 | 卷或 Docker 守护进程消失的仓库 |

## 退避与失败标记

恢复失败的仓库会以逐渐增长的间隔重试。

| 失败次数 | 下次尝试前的等待时间 |
|---------------|------------------------------|
| 1 | 1 分钟 |
| 2 | 2 分钟 |
| 3 | 5 分钟 |
| 4 | 15 分钟 |
| 5 次 | 30 分钟 |
| 6 次及以后 | 60 分钟 |

连续失败 5 次后，协调器会写入一个标记文件并记录一条错误日志。该标记在日志轮转后依然保留，表示该仓库需要运维人员处理。自动恢复仍会继续，每 60 分钟尝试一次。恢复成功后，该标记会被移除。

常见原因：

- 仓库许可证不受信任或已过期。
- 密钥文件被删除，导致没有磁盘密钥就无法挂载。
- Rediaccfile 有问题，例如语法错误，或 `up()` 总是失败。

## 检查恢复情况

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

每个标记文件都以仓库 GUID 命名。用 `rdc repo list` 把它与名称对应起来。排除原因后，下一次尝试会在 60 分钟内进行。若要在下一次定时器触发时就重试，请删除该标记和已保存的等待时间：

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## 相关内容

- [服务：开机自动启动](/zh/docs/services-autostart)
- [备份与恢复](/zh/docs/backup-restore)
