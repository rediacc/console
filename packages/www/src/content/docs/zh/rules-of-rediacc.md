---
title: "Rediacc 规则"
description: "应用要在 Rediacc 仓库中运行必须遵循的约定：Rediaccfile、compose、部署和常见错误。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: zh
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc 规则

每个仓库都运行在隔离的环境中，拥有自己的 Docker 守护进程、加密卷和专用的地址范围。遵循本页规则的应用可以在那里原样运行。网络、存储、实时迁移和安全各有自己的页面。

## Rediaccfile

- 每个仓库都需要一个 `Rediaccfile`，这是带有生命周期函数的 bash 脚本。
- `up()` 启动服务，`down()` 停止服务。`info()` 是可选的，用于报告状态。
- 该文件是通过 source 加载的，所以除环境变量外，它还可以使用 shell 变量。

| 变量 | 描述 |
|----------|-------------|
| `REDIACC_WORKING_DIR` | 已挂载仓库的根目录 |
| `REDIACC_NETWORK_ID` | 仓库隔离环境的标识符 |
| `REDIACC_REPOSITORY` | 仓库 GUID |
| `{SVCNAME}_IP` | 服务的地址，服务名称为大写 |

最小示例：

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **请使用 `renet compose`，绝不要使用 `docker compose`。** 它是机器上的 Rediacc 代理的命令，会应用网络隔离、主机网络、每个服务的地址和服务标签。
- **不要设置 `network_mode`。** 每个服务都会被强制使用主机网络。
- **不要设置由 `renet compose` 注入的标签**，例如 `rediacc.service_ip`。需要手动设置的标签列在[路由标签](/zh/docs/networking-labels)中。
- **`ports:` 映射会被忽略。** 添加 `rediacc.service_port` 以获得 HTTP 路由（没有它的服务不会得到路由），用 `rediacc.tcp_ports` 或 `rediacc.udp_ports` 转发其他端口。
- **不要用普通的 `docker run` 启动服务。** 当机器重启或仓库停止时，这样的容器会被移除，它写在 Docker 卷之外的所有内容也一并删除。由 `up()` 启动的 Compose 服务会在下次启动时重新创建。
- **重启策略是安全的。** 它们会被自动管理，已停止的容器会被恢复。
- **危险的设置会被拒绝。** `privileged: true`、`pid: host`、`ipc: host` 以及指向系统路径的主机绑定挂载，无论在 compose 中还是在 Docker API 上都会失败。

在每个容器内，`SERVICE_IP` 保存其自身的地址，`REDIACC_NETWORK_ID` 保存仓库环境的标识符。

## 部署

| 命令 | 作用 |
|---------|--------|
| `rdc repo up` | 在需要时挂载卷，然后运行 `up()` |
| `rdc repo down` | 运行 `down()`；`--unmount` 还会停止该应用的 Docker 并锁定卷 |
| `rdc repo fork` | 创建一个拥有自己 GUID 和环境的隔离副本，因为它与原仓库共享未改动的数据，所以无论大小，几秒内即可就绪 |
| `rdc repo promote <fork>` | 用分叉的数据替换原仓库的数据，同时保留其标识；旧数据会作为备份分叉保留，对其执行 `promote` 可以还原 |

部署之后，`repo up` 和 `repo fork --up` 会为每个带有 `rediacc.service_port` 标签的服务打印 URL 模式。路由会在几秒后生效。开发环境中出现的“Proxy is not running”警告仅供参考。

提升经过测试的分叉是安全的升级路径：分叉、升级分叉、验证，然后提升。

## 常见错误

| 错误 | 正确做法 |
|---------|---------|
| 在 Rediaccfile 中使用 `docker compose` | `renet compose` |
| `privileged: true` | 不需要。服务通过[标签或 `cap_add`](/zh/docs/services-privileges#capability-labels) 请求单项能力 |
| 在已存储的配置中使用原始 IP | 使用服务名称，它们在每个分叉中都能正确解析 |
| 用 `rdc term connect -c` 绕过失败的命令 | 用 `rdc feedback report` 报告该失败 |
| 旧版删除之后的残留 | `rdc machine prune <machine>` |

## 相关内容

- [网络规则](/zh/docs/rules-of-rediacc-networking)，了解地址、路由和存储
- [实时迁移规则](/zh/docs/rules-of-rediacc-criu)，了解检查点和恢复
- [安全规则](/zh/docs/rules-of-rediacc-security)，了解加密、沙箱和主机策略
- [服务](/zh/docs/services)
- [迁移指南](/zh/docs/migration)
