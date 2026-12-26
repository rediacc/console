---
title: "仓库密钥"
description: "把部署时的凭证注入容器，而不写入仓库镜像，并让它们不进入分叉。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: zh
sourceHash: "e76a68871a2026e5"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# 仓库密钥

每个仓库的密钥是部署时的凭证，它们被送达容器，却不会写入加密的仓库镜像。它们与仓库的数据分开存放，所以分叉永远不会继承它们。分叉从空的密钥映射开始，无法以生产主体的身份访问外部服务。

密钥是只写的。`get` 向人和代理返回的都是 SHA-256 摘要，而不是值。忘记的值请在密码管理器中查找并轮换。

关于设置、部署、验证和轮换的完整演练，请参见[管理密钥教程](/zh/docs/tutorial-managing-secrets)。

## 管理密钥

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **设置**新的键时使用 `--current ""`。
2. **取消设置**现有的键时，使用 `--current -`，并通过 stdin 传入它当前的值，以证明你知道该值。要**覆盖**一个键，先取消设置，再设置新值。
3. 在不知道先前值的情况下**轮换**，请改为传入 `--rotate-secret`。它会被审计为一次轮换。`--current` 和 `--rotate-secret` 互斥。

`-` 从 stdin 读取值，使其不会出现在 shell 历史和进程列表中。一次调用只读取一个值，所以覆盖需要两条命令。密钥绝不写在命令行上。上面的 `DB_HOST` 是一个地址，不是密钥，因此它的值可以写在那里。

## 传递方式

| 方式 | 传递 | 适用于 |
|---|---|---|
| `env` | 导出为 `REDIACC_SECRET_<KEY>`，在 compose 中以 `${REDIACC_SECRET_<KEY>}` 引用 | 应用已经从环境中读取的连接字符串 |
| `file` | 写入主机上由内存支撑的文件，通过 compose 的 `secrets:` 挂载，在 `/run/secrets/<name>` 读取 | 任何敏感内容。该值不会出现在 `docker inspect` 或进程环境中 |

同时使用两者的 compose 文件：

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

小写的名称（`stripe_live_key`）是容器内的文件名。主机路径末尾的大写部分与传给 `secret set` 的 `--key` 一致。`renet compose` 会填入 `${REDIACC_NETWORK_ID}`。

## 隔离规则

- 指向另一个仓库的密钥目录的 compose `secrets:`、`configs:` 或 `env_file:` 路径会被拒绝，`--unsafe` 也无法覆盖。
- Rediaccfile 沙箱只能读取它自己仓库的密钥。
- `rdc repo fork` 不会复制密钥。请在分叉上运行 `rdc repo secret set`，为它设置自己的密钥。

## 代理

`repo secret list` 和 `repo secret get` 以 MCP 工具的形式提供给 AI 代理，只返回名称和摘要。`set` 和 `unset` 保留在 CLI 中，代理在那里面对与人相同的 `--current` 关卡。当关卡拒绝时，JSON 错误会在 `errors[].next.options[].run` 中携带命令，代理会把它们原样转述给用户。参见 [AI 代理安全](/zh/docs/ai-agents-safety)。

## 相关内容

- [仓库](/zh/docs/repositories)
- [服务](/zh/docs/services)
- [命令速查表](/zh/docs/rdc-cheat-sheet#per-repo-secrets)
