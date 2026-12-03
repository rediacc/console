---
title: "开机自动启动"
description: "机器启动时自动挂载仓库并启动其服务。"
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: zh
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 开机自动启动

没有自动启动时，机器重启之后必须手动挂载并启动仓库。启用自动启动后，机器会在开机时挂载仓库、启动其 Docker 守护进程并运行 `up()`。关机时它会运行 `down()`、停止守护进程并关闭加密卷。

启用自动启动会把仓库的密钥文件存放在机器的磁盘上。之后，任何拥有该机器 root 权限的人都可以不用口令就挂载仓库。请先结合威胁模型权衡这一点。

## 启用和停用

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

自动启动开启期间，口令仍然有效。停用会移除存储的密钥。

## 在机器之间传输之后

在 `repo push`、`repo pull` 或迁移之后，新机器上的密钥文件已不再匹配。启用了自动启动时，`rdc repo up` 会检测到这一点并重新生成密钥文件，同时打印 `Refreshing keyfile credential for <guid>`。口令从不会被更改。自动启动关闭时会跳过该检查，检查失败也不会阻止部署。

## 开机之后的恢复

定期协调器会恢复开机之后宕机的仓库。参见[自动启动与恢复](/zh/docs/autostart-recovery)。

## 相关内容

- [服务](/zh/docs/services)
- [自动启动与恢复](/zh/docs/autostart-recovery)
- [仓库](/zh/docs/repositories)
