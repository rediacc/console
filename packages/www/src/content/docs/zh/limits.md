---
title: 限制与配额
description: >-
  适用于 Rediacc 仓库、服务、网络和存储的限制、最大值和配额的参考。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: zh
sourceHash: "086b080b3a432228"
sourceCommit: "1afcd90e5ab6624bd345bced25349c622c47c5e9"
---

# 限制与配额

本页汇总了影响部署的各项限制。其中三项是硬性的，不会随硬件而改变：每个仓库 61 个服务、Linux 6.1 的内核最低版本，以及 Let's Encrypt 对每个域名证书数量的上限。其余都是软性限制，会随机器增长。随方案而异的数字（仓库大小、用户、仓库数量、托管备份存储）见[定价页面](/zh/pricing)。

## 每个仓库的服务数

一个仓库最多同时运行 **61 个服务**。每个服务都有自己的私有 IP 地址，仓库的地址块包含 61 个位置。达到上限通常说明架构有问题：把边车和监控代理移到单独的仓库，或减少独立进程的数量。

## 仓库与分叉

每台机器上的仓库数量没有硬性上限，由磁盘、内存和 CPU 决定：

| 资源 | 影响 |
|---|---|
| 磁盘 | 每个仓库都经过加密并存放在数据存储池中，所有仓库都必须能放进该存储池 |
| 内存 | 每个运行中的仓库都会启动自己的 Docker 守护进程和容器 |
| CPU | 并行的启动、备份和分叉操作会增加临时负载 |

拥有 32 GB 内存和 500 GB 存储的机器通常可运行 100 个或更多仓库。分叉同样没有限制。分叉与其来源共享未改动的数据，拥有自己的地址和 Docker 守护进程，只有创建之后写入的数据才占用磁盘。

## 数据存储与仓库大小

数据存储是在机器设置时创建的固定大小的存储池。它不会自行增长。

- 建议的最小值为 50 GB，最大值是整块磁盘。
- 需要手动[扩大存储池](/zh/docs/setup-datastore#grow-a-datastore)。机器设置时创建的存储池在使用中扩容，附加的本地存储池需离线扩容。
- 该存储池需要 **Linux 内核 6.1 或更高版本**。

每个仓库在创建时都设定了最大大小，默认为 10 GB。可用 `rdc repo resize` 手动更改，或设置[自动大小策略](/zh/docs/repositories-storage#automatic-size-policy)，让机器在线增长，直到一个明确的上限。只有仓库会自动增长，存储池从不会。仓库只占用已写入的部分，[`repo trim`](/zh/docs/repositories-storage#reclaim-space-with-trim) 会把释放的空间归还给存储池。各配额之和可能超过存储池，所以请留意[存储健康报告](/zh/docs/monitoring#storage-health)。

## CLI

| 限制 | 值 |
|---|---|
| 每台机器上并发的 `rdc` 命令 | 不限；每个命令会打开自己的 SSH 连接 |
| 并行的仓库启动（`repo up --all`） | 默认 3，用 `--concurrency` 设置 |
| `rdc` 会话时长 | 无超时 |

## 相关内容

- [端口、路由与证书](/zh/docs/limits-networking)
- [备份限制与配额](/zh/docs/limits-backups)
- [支持的系统与检查点限制](/zh/docs/limits-platform)
- [要求](/zh/docs/requirements)
