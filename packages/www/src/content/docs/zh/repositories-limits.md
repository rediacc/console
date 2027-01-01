---
title: "仓库资源限制"
description: "限制仓库的内存、CPU、磁盘 I/O 和进程数，并为其提供内存卷。"
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: zh
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 仓库资源限制

仓库默认没有内存、CPU 或 I/O 限制，所以一个繁忙的仓库可能会占用主机以及同一主机上其他所有仓库的资源。限制会约束整个仓库：它的容器、它的 Rediaccfile `up()` 和 `down()`，以及它的内存卷。

## 设置限制

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| 参数 | 含义 |
|---|---|
| `--memory-max` | 内存上限（`10G`）。达到上限时，仓库的某个容器会被 OOM 终止，而仓库之外的任何内容都不会 |
| `--memory-high` | 低于上限的限流点，超过它后会更积极地回收内存 |
| `--cpu-max` | 以核数（`4`、`2.5`）或百分比（`250%`）表示的 CPU 上限 |
| `--io-max` | 磁盘上限：`rbps=`、`wbps=`（每秒字节数）、`riops=`、`wiops=`（每秒操作数）的任意子集 |
| `--pids-max` | 进程数上限 |
| `--ram-volume` | 内存卷的大小（见下文） |
| `--clear-limits` | 移除所有限制和内存卷 |
| `--force` | 允许设置低于仓库当前用量的内存上限 |

- 值 `max` 会移除单项限制，例如 `--memory-max max` 或 `--io-max wbps=max`。
- 更改会应用到正在运行的仓库，无需重启。
- 达到上限时，只有持有最大进程的容器会被终止。其他容器和所有其他仓库继续运行。
- `rdc machine status` 会显示内存用量与上限的对比、OOM 终止次数和内存卷，并指出每一个没有内存上限的仓库。

## 谁可以更改限制

仓库的容器、Rediaccfile 和终端会话既不能读取也不能更改其限制。更改 grand 仓库限制的 AI 代理需要 `REDIACC_ALLOW_GRAND_REPO`，与路径授权相同。分叉则不需要。

分叉会继承其父仓库的限制和内存卷，所以设有上限的仓库的分叉绝不会无限制地运行。

## 内存卷

`--ram-volume 8G` 会在仓库挂载点内的 `.ram` 处为仓库提供一个内存盘。容器像绑定任何仓库路径一样绑定其中的路径，例如 `./.ram/data:/var/lib/data`。

它的页面计入内存上限，所以上限必须比卷的大小至少高出 1 GB。`--memory-max 10G --ram-volume 8G` 会被接受，而 `--memory-max 8G --ram-volume 8G` 会被拒绝。

| 事件 | 丢失什么 |
|---|---|
| `repo down --unmount`、计划内重启 | `down()` 没有保存的所有内容 |
| 崩溃、断电、计划外重启 | 自上次 `down()` 以来的所有内容 |
| 备份或分叉 | 该卷不属于镜像的一部分。分叉的 `up()` 会从父仓库最近一次保存的内容中恢复 |

卷挂载期间，`up()` 和 `down()` 会收到 `REDIACC_RAM_DIR`。推荐的做法是：在 `up()` 中，仅当 `$REDIACC_RAM_DIR/.restored` 不存在时，把已保存的数据恢复到 `$REDIACC_RAM_DIR`，然后创建该标记。在 `down()` 中，先停止服务，再把数据复制到仓库内一个用于保存的目录。

## 分叉的出站流量

`--egress <policy>` 设置分叉可以在网络上访问什么：`none`、`registry`、`open`，或以逗号分隔的主机列表。在除 `none` 以外的任何策略下，分叉的镜像都由它自己的 Docker 守护进程从已知的容器镜像仓库下载。`--egress-shells bound|exempt` 选择终端和 VS Code 的 shell 是否遵循该策略。

没有人为其指定策略的分叉使用 `registry`：分叉本身访问不到外部的任何地方，只有它的 Docker 守护进程会下载镜像。要让分叉向外连接，请指明它需要的地址：`rdc repo policy set orders:test --egress api.example.com`。分叉中自行向某个镜像仓库发请求的程序，也需要把该仓库的主机列在其中。分叉仍可通过所在机器的域名服务器解析名称，并可凭令牌读取该机器的指标。`--egress none` 会连名称解析一并禁止。

分叉持有应用的真实数据和密码，因此谁可以放开它的网络很重要：

| 内容 | 终端前的人 | AI 代理、脚本 |
|---|---|---|
| 为容器指定单个名称和单个地址 | 可以 | 可以，最多 16 个，除非有人设置了 `none` |
| 整个互联网（`open`）或 `10.0.0.0/8` 这样的网段 | 可以 | 不可以 |
| 让它自己的终端访问互联网（`--egress-shells exempt`） | 可以 | 可以 |
| 让邮件发送程序、定时任务和后台任务服务运行（`--workers run`） | 可以 | 不可以 |
| 关闭网络、暂停后台任务服务 | 可以 | 可以 |

代理也可以指明一个真实邮件服务的地址。`rdc repo policy get orders:test` 和 `rdc machine status <machine>` 会显示是谁在什么时候指定了哪个地址。

名称必须是某一台主机的名称：代理指定 `com`、`github.io` 或 `127.1` 会被拒绝。代理给出的一个名称最多放开 32 个公网地址，并且每隔几分钟重新解析一次。策略是按地址生效的。位于 CDN 等共享前端之后的名称，也会同时放开那里的其他网站。

分叉同样访问不到它所在机器的其余部分：访问不了其他仓库、路由器，也访问不了主机上的邮件服务器。如果应用要调用它自己的公网名称，例如位于 `auth-test.example.com` 的登录页面，就需要把该名称写进策略。如果该名称指向本机且由代理给出，则只开放 80 和 443 端口。位于自有路由器（NAT）之后的机器不知道自己的公网地址，因此在那里会开放该地址的所有端口。这样一来，分叉就能使用本机上任何应用通过 Web 向公众提供的一切，包括真实的应用。

该策略适用于容器。分叉的终端有单独的设置：`--egress-shells bound` 是默认值，让终端受同一策略约束。当 AI 代理在分叉中工作时，请保持这个设置。

分叉中的容器使用 `--network host` 或 `none`。在其网络受限期间，其他 Docker 网络会被拒绝。

## 分叉中的后台任务服务

分叉会暂停那些发送邮件、执行定时任务或处理队列的服务。`renet compose up` 不会启动它们，Docker 也会拒绝以任何其他方式启动它们。如果某个 `up()` 需要其中一个服务，例如使用 `renet compose exec worker`，它会失败并指出该服务的名称。单独的命令仍可在后台任务服务的镜像中运行，例如数据库迁移：`renet compose run worker bin/migrate`。服务通过两种方式识别：

- 它带有 `rediacc.park` 标签。
- 它的名称中以完整单词的形式包含以下之一：`cron`、`crond`、`cronjob`、`scheduler`、`mailer`、`smtp`、`worker`、`queue`、`webhook`、`celery`、`celerybeat`、`celeryworker`、`beat`、`sidekiq`。单词后带复数或数字也算，如 `mail-worker-2` 或 `webhooks`。`mail` 后面跟另一个单词也算，如 `mail-sender`。只是单词的一部分则不算：`micronaut` 会照常运行。

未被识别的服务不会被暂停，即使它自己发送邮件也是如此。给它加上标签 `rediacc.park` 即可指明它。反过来，只是名称像后台任务服务的服务，例如名为 `queue` 的消息代理，需要加上标签 `rediacc.park: none` 才会启动。

`rdc repo policy set orders:test --workers run` 让这些服务从该分叉下次启动起在这一个分叉中运行，`--workers held` 则重新暂停它们。分叉的网络仍按其策略执行，因此在 `registry` 下运行的邮件发送程序依然连不上任何邮件服务器。只有终端前的人才能下达 `run`。该命令会拒绝 AI 代理、脚本和 `--yes`。

在 Kubernetes 集群上，下次启动会恢复 Rediacc 此前停止的 CronJob 和后台任务服务。被别人暂停的 CronJob 会保持暂停状态，命令会指出它的名称。分叉的网络策略不覆盖集群：`--egress` 对其中的 Pod 不起作用。

| 分叉发生了什么 | 它的网络策略和后台任务服务 |
|---|---|
| 再次分叉，或推送到另一台机器 | 新副本从 `registry` 和 `held` 开始 |
| 用 `rdc repo migrate` 迁移 | 两者随之迁移。如果迁移不是由人下令的，后台任务服务会保持暂停，开放的网络也不会随之迁移。如果有人在两台机器上分别设置了其中一项，则以限制更严的设置为准 |
| 被提升 | 该应用成为原始应用，并运行它的后台任务服务。它的旧数据变成一个使用 `registry` 和 `held` 的分叉 |

## 用旧版本创建的分叉

用旧版本创建的分叉还没有策略，而且可能有人每天都在使用它。机器更新时，每个分叉会被检查一次：

| 检查时分叉的状态 | 会发生什么 |
|---|---|
| 正在运行 | 保持原样：网络开放，后台任务服务照常运行 |
| 因崩溃或重启而停止，且设置了自动启动 | 同上 |
| 处于停止状态 | 下次启动时使用 `registry` 和 `held`，启动时会说明它此前是开放的 |
| 处于停止状态，且它自己的许可证或机器上关于它的记录表明它是一个应用 | 不做任何改动，除非它的镜像显示它是从该应用复制来的。`rdc` 会指出它的名称，并在下次于终端启动时询问 |

机器重启时不会检查任何内容。自行启动的分叉会像以前一样运行，直到 `rdc` 再次对那台机器执行操作。

在有人对这样的分叉做出决定之前，`rdc machine status` 和 `rdc repo list` 会列出它。请做一次决定：

- `rdc repo policy set orders:test --egress open --workers run` 让它保持开放。
- `rdc repo policy set orders:test --egress registry --workers held` 将它封闭。

## 分叉还是恢复出来的应用

用 `rdc repo fork` 创建的仓库明确是分叉。而备份无论成为副本还是应用本身，看起来都一样。副本像分叉一样以受限状态启动，分叉的备份总是成为副本。对于应用的备份，`rdc backup restore` 会先查看该应用是否仍在它的机器上：

| 应用的状态 | 在终端中 | 在脚本中 |
|---|---|---|
| 仍在它的机器上 | 询问。按 Enter 表示副本 | 副本，这样不会有任何邮件被发送两次 |
| 已不在该机器上 | 询问。按 Enter 表示应用本身 | 应用本身 |
| 位于一台没有响应的机器上 | 询问。按 Enter 表示应用本身 | 应用本身，并给出警告 |

`--lineage fork` 或 `--lineage original` 可以事先指明。当机器没有响应时，Web 控制台会要求做出这一选择，而 AI 代理会被拒绝。AI 代理只能指定 `fork`。应用本身启动时网络开放，并运行全部后台任务服务。

此前恢复或上传到现有应用某个标签（例如 `orders:old`）中的仓库，两种情况都有可能。在有人说明它是什么之前，它保留现有的网络和后台任务服务，每次启动都会打印一条警告。请说明一次：

- 真实应用使用 `rdc repo policy set orders:old --lineage original`。
- 副本使用 `rdc repo policy set orders:old --lineage fork`。

只有终端前的人才能做此说明。该命令会拒绝 AI 代理、脚本和 `--yes`，并且此时不做任何改动。把它认定为副本，也就意味着 AI 代理可以像对任何其他分叉一样修改或删除它，因此命令在执行前会先询问。

在此之前，人也可以用 `--egress` 限制它的网络。为分叉设置的内容，即使机器丢失了相关记录也仍然有效：暂停了后台任务服务的分叉会继续暂停它们。

`rdc machine status <machine>` 显示每个分叉的策略、它的后台任务服务是否运行，以及是谁在什么时候设置的。它会列出每一个仍在等待答复的仓库。这些规则适用于通过 `rdc` 下达的操作。机器上的 root 用户不受这些规则约束，因此 root 访问权限只应授予有权做此决定的人。

## 相关内容

- [仓库](/zh/docs/repositories)
- [存储与容量规划](/zh/docs/repositories-storage)
- [服务](/zh/docs/services)
