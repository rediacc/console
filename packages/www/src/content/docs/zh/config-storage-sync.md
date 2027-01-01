---
title: 配置存储注册与同步
description: "把 CLI 连接到配置存储，没有浏览器的服务器也可以（使用机器机密），还能离线读取和恢复版本。"
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: zh
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# 注册与同步

`rdc vault enable` 会把当前使用的 CLI 配置连接到加密存储。连接之后，配置会在每条命令执行时同步，读取可以离线进行，旧版本也可以恢复。

## 连接 CLI

1. 用 `rdc auth login` 登录。
2. 运行 `rdc vault enable`。CLI 会打印一个链接和一个**配对码**，例如 `7KQ2-M9XD-P4RT`。
3. 在已登录同一账户的浏览器中打开该链接，并输入终端中的配对码。
4. 用解锁密钥解锁。
5. CLI 把其设备密钥存入操作系统的密钥环，并报告成功。

请求会在 10 分钟后过期，按 Ctrl+C 可取消。CLI 和浏览器从不直接通信，所以它在没有浏览器的服务器上、在浏览器位于 Windows 的 WSL 中，或使用手机时都能工作。被调包的链接会无法通过配对码比对，不会释放任何内容。

当存储为空时，启用会用本地配置为其填充，并拉取回来以证明往返正常。当服务器副本仍为空时（例如刚在门户中完成首次设置后），CLI 会询问是否将本地配置上传到其中。当存储已有内容时，启用会与其对账，遇到真正的分歧时会中止，除非传入 `--force`。`--config-id <id>` 会连接到已有的配置。

## 无界面机器

没有浏览器的服务器或 CI 运行器使用机器机密注册。

1. 在存储处于解锁状态时，在 **机器机密** 页面生成机密。`RM1-` 机密连同其 ID 只显示一次，范围限于门户中选定的团队。
2. 为同一团队创建带有 `config:enroll` 范围的 API 令牌。其他团队的令牌无法注册该密钥。
3. 注册：

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

机密来自 `REDIACC_MACHINE_SECRET`，否则来自标准输入，再否则来自隐藏的提示输入，绝不作为命令行参数。机器机密以生成它的成员的身份行事。吊销它会停止新的注册及其令牌。

## 离线读写

- **读取可离线进行**，数据来自加密缓存，并带有过期警告，指明缓存的版本和时间。
- **写入需要服务器**，并且失败即关闭。命令成功就意味着更改已经在服务器上。
- **并发编辑**来自两台机器时，通过拉取、重放和推送来合并，所以别处同时进行的编辑不会被覆盖。
- **没有 `remote` 块的本地配置**完全可以离线使用。

## 封存的本地缓存

启用远程存储的配置默认会在磁盘上封存。缓存文件中的每个机密都以密文形式保存，所用的随机密钥存放在操作系统密钥环中（Secret Service、Keychain、DPAPI 或 Linux 内核密钥环）。机器名和仓库名等公开字段仍可读取，因此列出它们不需要密钥。

- **封存在下一次写入时进行。** 已有的远程配置会在下次保存时封存（包括缓存刷新），其 `.bak` 副本会被封存后的字节覆盖。本地配置不会以这种方式封存。
- **可选的主密码。** `rdc config master-password set` 会在密钥环密钥之上再加一层密码，`change` 和 `remove` 用于管理它。密码通过提示或 `--password-file` 读取，从不通过带值的选项读取。
- **选择退出。** `rdc config seal off` 让配置保持未封存，`rdc config seal on` 重新封存，`rdc config seal status` 显示状态。
- **如果密钥环密钥丢失**（例如重启清空了 Linux 内核密钥环），CLI 会从存储重新拉取配置，用新密钥封存，并输出一次通知。离线时列出仍可工作，读取机密则会提示运行 `rdc vault refresh`。密钥丢失后无法读取已保存的 API 令牌，因此需要运行 `rdc auth login`。
- **`REDIACC_SECRET_STORE=file` 会禁用封存。** 密钥将以明文放在配置旁边，因此写入会在给出通知后以未封存状态继续，`rdc config seal on` 会失败。
- **停用存储**（`rdc vault disable` 或 `--local`）会解除配置的封存并删除密钥环条目。

## 同步的内容

配置中的所有内容都会同步，只有这些设备本地的字段除外：`schemaVersion`、`version`、`remote`、`encryption`、`renetPath`、`credentials.masterPasswordVerifier`、`account.accountServer` 和 `account.e2ePublicKey`。

## 版本与恢复

服务器保留每个配置最近的 50 个版本。

```bash
rdc vault versions
rdc vault restore <version>
```

恢复会把旧内容作为一个新版本发布到当前版本之上，每台设备在下次拉取时都会收到它。`rdc vault status` 显示连接状态，`rdc vault disable` 则断开连接。

## 相关内容

- [配置存储](/zh/docs/config-storage)
- [密钥与恢复](/zh/docs/config-storage-keys)
- [配置结构](/zh/docs/architecture-config)
