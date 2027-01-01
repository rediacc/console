---
title: 要求
description: 运行 Rediacc 所支持的工作站和服务器平台。
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: zh
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 要求

这里涉及两台机器：运行 `rdc` CLI 的工作站，以及托管仓库的一台或多台服务器。工作站通过 SSH 驱动服务器，所以两端的要求各不相同。

## 工作站

| 平台 | 最低要求 |
|----------|---------|
| macOS | 12（Monterey），Intel 或 Apple Silicon |
| Linux x86_64 | glibc 2.31 或更高（Ubuntu 20.04、Debian 11、Fedora 34 或更新版本） |
| Windows | 10，通过 PowerShell 安装程序 |

工作站还需要一对 SSH 密钥，以及到每台服务器 SSH 端口（默认 22）的网络访问。Alpine 3.19+ 和 Arch Linux 也可以安装 CLI，但不能作为服务器。参见[安装](/zh/docs/installation)。

## 服务器

服务器以 root 身份运行 Rediacc 代理。它让每个仓库保持加密，并为每个仓库提供一个相互隔离的 Docker 守护进程。关于哪个工具在哪里运行，请参见 [CLI 与服务器代理](/zh/docs/cli-and-server-agent)。

### 支持的操作系统

每个拉取请求都会测试五个发行版，它们是仅有的受支持发行版。全部运行在 `x86_64` 上。

| 操作系统 | 版本 | 内核 | 强制访问控制 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS（推荐） | 6.8 | AppArmor |
| Debian | 13 | 6.12 | 可使用 AppArmor |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10，搭配 UEK | UEK | SELinux enforcing |

其他带有 Docker 的 systemd 发行版可能可以使用，但可能在升级时无预警地出问题。

Rediacc 的加密存储需要一个内核存储模块，而 RHEL 10 的原版内核不带它，所以 Rocky Linux 10、AlmaLinux 10 和 RHEL 10 不能作为服务器。Oracle Linux 10 可以，因为其 Unbreakable Enterprise Kernel（UEK）包含该模块。

### Oracle Linux 10：启用 Landlock

Landlock 内置于 UEK，但默认的启动列表中没有它，而仓库的 shell 和传输需要它。添加它，然后重启：

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### 安全策略

设置过程不会安装自定义的 SELinux 策略或 AppArmor 配置文件。在每个受支持的操作系统上，仓库容器都在主机默认的容器策略下运行。只有当服务的 compose 文件写明 `security_opt: [apparmor=unconfined]` 时，该服务才会脱离 AppArmor 配置文件。需要更严格容器约束的主机，必须在部署之前自行配置。设置期间出现拒绝时，请参见 [Rediacc 规则](/zh/docs/rules-of-rediacc)和[故障排除](/zh/docs/troubleshooting)。

### 账户与资源

- 拥有 `sudo` 权限的用户，最好无需密码
- 工作站的公钥位于 `~/.ssh/authorized_keys` 中
- 至少 20 GB 的可用磁盘，更大的工作负载需要更多
- 用于拉取 Docker 镜像的互联网访问，或私有镜像仓库

### 由设置安装的内容

`rdc machine setup` 会安装 Docker、containerd、磁盘加密工具和 Rediacc 代理。它们都不需要手动安装。带 `--offline` 时，Docker 及其工具必须已经存在。

**不止一台机器。** 一台服务器足以起步。要继续扩展，最多有四步，每一步都是可选的：

1. **一台服务器。** `rdc machine setup` 会在服务器自身的磁盘上创建本地数据存储。参见[数据存储](/zh/docs/setup-datastore)。
2. **多台服务器。** `rdc repo push <repo> --to <machine>` 把仓库复制到另一台服务器，`rdc repo migrate <repo> --to <machine>` 则只需短暂停机即可把它迁过去。参见[机器间复制](/zh/docs/backup-restore-machine-copy)和[迁移仓库](/zh/docs/repositories-migrate)。
3. **共享存储。** 位于外部 Ceph 集群上的数据存储把数据分散在许多磁盘和机器上。同一时间由一台机器持有它，`rdc datastore attach <datastore> --to <machine>` 可把它转移到另一台机器，因此出故障机器的存储可以被接管（`--force` 会隔离未能干净交出存储的持有者）。参见[使用 Ceph 作为共享存储](/zh/docs/setup-datastore#use-ceph-for-shared-storage)。
4. **集群。** `rdc cluster create` 会构建 Kubernetes（k3s）集群。当卷位于 Ceph 上时，`rdc cluster fork` 和 `rdc cluster migrate` 可把整个运行中的集群复制或迁移到使用同一 Ceph 存储的其他机器上。参见 [Kubernetes](/zh/docs/kubernetes) 和 [Kubernetes 集群](/zh/docs/kubernetes-clusters)。

每个集群节点计为一台机器。参见[机器与集群](/zh/docs/subscription-licensing-slots#clusters)。

## 本地虚拟机

用 `rdc ops` 在本地测试部署，在 Linux 上需要 KVM，在 macOS 上需要 QEMU。参见[实验性虚拟机](/zh/docs/experimental-vms)。

## 相关内容

- [安装](/zh/docs/installation)
- [机器设置](/zh/docs/setup)
- [快速开始](/zh/docs/quick-start)
- [限制与配额](/zh/docs/limits)和[订阅与许可](/zh/docs/subscription-licensing)，了解方案的机器限制
