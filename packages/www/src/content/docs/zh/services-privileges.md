---
title: "权限与能力"
description: "Rediaccfile 函数可以做什么，运维人员如何授予更多权限，以及容器可以请求哪些能力标签。"
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: zh
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 权限与能力

`up()` 和 `down()` 以统一用户（`rediacc`）而不是 root 的身份运行，处于一个限制其读写位置的沙箱中。运行环境是为这个函数专门构建的：包含[服务](/zh/docs/services)中列出的变量、仓库的 `REDIACC_SECRET_*` 值和一个最小的 `PATH`。任何情况下都无法使用 `sudo`。内核没有沙箱的机器会拒绝 `up()` 和 `down()`，而不会在无约束的情况下运行它们。

## 什么会失败以及如何修复

当某一行需要的权限超出默认值时，它会带着沙箱的错误失败。日志和 CLI 会打印对应的 Rediaccfile 行以及授权命令。

| Rediaccfile 做了什么 | 看到什么 | 修复 |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | 去掉 `sudo`。该步骤要么不需要 root，要么需要授权 |
| 对容器所有的目录执行 `chown` 或 `rm -rf` | `Operation not permitted` | 在一次性容器中以 root 身份运行该步骤：`renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| 在挂载点中写入 `.env` 或其他文件 | 可以工作，文件归统一用户所有 | 无 |
| 读取受保护的系统路径或块设备 | `Permission denied` | 请运维人员授予路径权限 |
| 直接读取文件密钥 | `Permission denied` | 使用 compose 的 `secrets:` 或 env 模式的密钥 |
| 没有设备授权就运行 `nvidia-smi` | 设备缺失 | 授予该设备，参见 [GPU](/zh/docs/gpu) |
| `sysctl -w` | `Permission denied` | 由管理员在机器上设置一次 |

## 授予更多访问权限

只有运维人员能在仓库之外授予访问权限：

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` 添加一个路径，除非带有 `:rw`，否则为只读。机器会拒绝触及另一个仓库、数据存储或 Rediacc 自身配置的路径。
- `--root` 以 root 身份运行函数，且不降权。冷备份会拒绝这样的仓库。
- 除非运维人员在代理启动之前设置了 `REDIACC_ALLOW_GRAND_REPO`，否则代理不能授予 `--root`。
- 分叉在没有任何授权的情况下启动。

## 声明 Rediaccfile 需要什么

注释行用来声明一项需求。它只是请求，不授予任何权限：

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` 会把声明与授权进行比较。缺少某项授权时，`up()` 会在运行任何一行之前被拒绝，并且消息会打印确切的授权命令。`down()` 从不检查它，所以被编辑的注释无法阻止运维人员的 `repo down`。`machine converge` 会把这样的仓库作为 `needs_lifecycle_grant` 跳过。

## 能力标签

容器以最小的一组 Linux 能力启动。服务通过 compose 标签请求更多：

| 标签 | 授予 | 适用于 |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`、`SYS_PTRACE`、`NET_ADMIN` | CRIU 检查点和恢复。此版本不接受 `--checkpoint`。参见[实时迁移规则](/zh/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` 和 `/dev/net/tun` | 容器内的 WireGuard 客户端 |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

每个服务都使用主机网络，所以请把 WireGuard 隧道限制在容器内的网络命名空间中，以免它更改主机的路由。无论标签如何设置，`privileged: true`、`pid: host` 和 `ipc: host` 等选项都会被拒绝，仓库的 Docker 守护进程会以 `403` 回应。

## 相关内容

- [服务](/zh/docs/services)
- [GPU](/zh/docs/gpu)
- [AI 代理安全](/zh/docs/ai-agents-safety)
