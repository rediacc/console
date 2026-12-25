---
title: "备份目标位置"
description: "把每个备份策略发送到多个存储，从持有最佳快照的存储恢复，并按目标位置查看各自的状态行。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: zh
sourceHash: "cdc6acbdaa08f607"
sourceCommit: "78e85ff14509a3c49a30d39e88c6c70d35e5afa2"
---

# 备份目标位置

一个备份策略可以写入多个存储。每个目标位置都是一个独立的恢复点，有自己的快照和状态行，所以某个存储出现故障不会影响其他存储。所有存储都属于同一个账户。

## 存储

每个订阅都有一个名为 `home` 的存储，未指定存储的目标位置会写入这里。还可以注册另外两种类型。

- `hosted-r2`：第二个托管区域。注册时需要提供 ID 和区域。
- `customer-s3`：S3、RustFS 或任何兼容 S3 的服务上的存储桶。注册时需要提供 ID、HTTPS 端点、存储桶、签名区域（默认为 `us-east-1`）和一对访问密钥。

机器从不持有客户存储桶的密钥，只持有针对某一个存储的短期 URL。

注册是账户 API 调用，而不是 `rdc` 命令：`POST /backups/stores` 用于注册，`GET /backups/stores` 用于列出，`DELETE /backups/stores/<id>` 用于停用。更改需要带有 `backup:manage` 范围的 API 令牌，该令牌由当前的组织所有者或管理员创建，列出则需要 `backup:read`。每次更改都会被审计，任何列表都不会显示密钥。

服务器在接受存储之前会先检查它。不强制校验和的存储会被拒绝，端点必须是内部网络之外、443 端口上的 HTTPS，拒绝删除的存储会被注册为禁用清理。重复注册已有的 ID 会轮换其凭证。只要有已启用的目标位置指向某个存储，就不能停用它，`home` 也不能停用。

套餐限制存储数量（含 `home`）：免费许可证 1、免费 2、Professional 3、Business 5、Enterprise 10。

## 为目标位置指定存储

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` 需要配合 `--destination` 使用，默认为 `home`。同一策略的两个已启用目标位置不能指向同一个存储，未注册的存储会被拒绝，并附上已注册 ID 的列表。

每次计划运行会按声明顺序，为每个已启用的目标位置各拍一个快照。某个目标位置失败不会跳过下一个，运行仍会以非零状态退出。`--replicate-from <storeId>` 会让某个目标位置成为副本，由账户服务器从另一个存储填充，所以机器不会向它上传任何内容。

## 从某个存储恢复

`backup restore`、`backup browse --at` 和 `backup download --store` 都接受 `--from <storeId>`。

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

不带 `--from` 时，账户服务器会对持有该谱系的各个存储排序，最新快照通过最近一次验证的存储排在最前。命令从那里开始，当故障属于该存储时（服务器错误、授权被拒绝或端点无响应）再换下一个。快照缺失、过期或损坏在任何存储中表现都一样，所以会直接显示该错误。带 `--from` 时，只会读取指定的存储。如果无法读取排序，则使用 `home`。

## 每个目标位置的状态

`rdc backup status` 会为每个目标位置输出一行：存储、最近一次运行及其结果、最新的快照、最近一次验证结果，以及是否启用了清理。最新的快照可能属于机器上的任意一个仓库，因此另有两列逐个列出仓库：`stopped` 列出自身备份已逾期的仓库，`noBackup` 列出没有自身备份的仓库。有备份停止时，命令以退出码 1 结束。缺少备份则不会，因为计划可能有意排除某个仓库。账户无法报告的存储显示 `-`，错过运行的检查则按存储分别进行。

## 配额与清理

托管存储按实际存储的唯一物理字节数计入套餐配额，可通过 `rdc backup usage` 查看。客户存储桶的字节数不计入，但为它保留的元数据与托管存储一样计量。

禁用清理的存储会保留每个对象。过期的快照不再提供恢复，存储桶会不断增长，直到用同一个 ID 重新注册，并换上具有删除权限的密钥。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [保留与存储](/zh/docs/backup-restore-retention)
- [计划备份](/zh/docs/backup-restore-schedules)
