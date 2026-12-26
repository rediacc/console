---
title: 执行器访问与机器通行证
description: 人员和命令服务如何访问机器，以及如何限制 SSH 密钥可以从哪些地址连接
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: zh
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 执行器访问与机器通行证

人员和命令服务通过短期通行证访问机器，组织还可以限制每个 SSH 密钥可以从哪些网络地址连接。执行模型请参见[代理与执行器](/zh/docs/proxy-and-executor)。

## 机器通行证

机器通行证是一份有效期约 8 小时的 SSH 证书，由组织管理员持有的授权方签名。机器信任的是该授权方，而不是单个密钥。被移除的成员会在通行证过期时失去机器访问权限，通过紧急切断则会立即失去。

## 记录主机身份

命令服务只连接已记录主机密钥的机器。主机密钥发生变化时会被拒绝，直到管理员确认新的密钥。

```bash
rdc machine scan-keys <machine>
```

`--dry-run` 只显示扫描而不记录。Web 控制台提供同样的步骤，并显示指纹供确认。

## 限制来源地址

配置中的 `access` 部分保存 SSH 密钥允许的 IPv4 和 IPv6 范围，可在整个配置、每个密钥或每台机器上设置。之后机器只接受来自其执行器所连接地址的密钥。

1. 用托管执行器的范围注册密钥：

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   这两个范围是观察到的托管执行器出口范围，而不是公布的列表，所以可能会变化。

2. 把密钥分配给机器：

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`、`--ipv6` 和 `--clear-ranges` 可调整该机器的范围。

3. 先预览，再把访问行写入机器：

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. 用 `rdc machine access show <machine>` 查看生效的行。

`machine setup` 会重新应用访问行，所以重建的机器会恢复其限制。

## 被拒绝的推送

| 错误 | 含义 | 操作 |
|---|---|---|
| `ACCESS_LOCKOUT` | 该推送会把当前的 SSH 会话锁在外面，因为其地址在所用密钥的范围之外。不会写入任何内容。 | 把当前地址加入范围，或从允许的地址推送 |
| `ACCESS_FILE_CHANGED` | 在此期间机器上的文件发生了变化。没有应用任何内容。 | 重试推送 |

## 相关内容

- [代理与执行器](/zh/docs/proxy-and-executor)
- [安全模型](/zh/docs/security-model)
- [Web 控制台](/zh/docs/web-console)
