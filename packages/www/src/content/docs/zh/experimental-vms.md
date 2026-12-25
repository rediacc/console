---
title: "实验性虚拟机"
description: "用 rdc ops 创建本地虚拟机集群，用于开发和测试。"
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: zh
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 实验性虚拟机

`rdc ops` 会在工作站上创建一个由虚拟机组成的小型集群。它不需要云提供商，使用的基础设施与 CI 中的集成测试相同。典型用途是在隔离环境中试用平台、调试仓库配置，以及在本地运行测试。

## 平台支持

| 平台 | 后端 | 状态 |
|---|---|---|
| Linux x86_64 | KVM（libvirt） | 在 CI 中测试 |
| macOS Intel | QEMU 搭配 HVF | 在 CI 中测试 |
| Linux ARM64 | KVM（libvirt） | 支持，未在 CI 中测试 |
| macOS Apple Silicon | QEMU 搭配 HVF | 支持，未在 CI 中测试 |
| Windows | Hyper-V | 计划中 |

KVM 虚拟机使用桥接网络，在 `192.168.111.x` 上获得直连 IP。在 macOS 上，QEMU 使用用户模式网络，SSH 通过转发的本地端口进行。

## 设置

1. 安装前提条件，或按照下面的手动步骤操作：

   ```bash
   rdc ops setup
   ```

   在 Linux 上手动安装：`sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`，然后 `sudo systemctl enable --now libvirtd`。在 macOS 上：`brew install qemu cdrtools`。

2. 验证它们。该命令会逐项报告每个前提条件是否通过：

   ```bash
   rdc ops check
   ```

## 创建并使用集群

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

完整的 `rdc ops up` 会创建桥接节点（ID 1）和两个工作节点（ID 11 和 12）。`--basic` 只创建桥接节点和第一个工作节点。

## `rdc ops up` 的选项

| 选项 | 作用 |
|---|---|
| `--basic` | 桥接节点和一个工作节点 |
| `--lite` | 跳过虚拟机的创建，只设置 SSH 密钥 |
| `--force` | 重新创建已有的虚拟机 |
| `--parallel` | 并行创建虚拟机 |
| `--skip-orchestration` | 只创建虚拟机，不部署 Rediacc 服务 |
| `--backend <kvm\|qemu>` | 覆盖检测到的后端 |
| `--os <name>` | 操作系统镜像，默认 `ubuntu-24.04` |
| `--debug` | 详细输出 |

## 虚拟机规格

桥接节点有 1 个 CPU、1024 MB 内存和 8 GB 磁盘。工作节点默认为 2 个 CPU、4096 MB 和 16 GB。可以用这些变量覆盖工作节点的规格：

| 变量 | 默认值 | 含义 |
|---|---|---|
| `VM_CPU` | 2 | 每个工作节点的 CPU 核数 |
| `VM_RAM` | 4096 | 每个工作节点的内存（MB） |
| `VM_DSK` | 16 | 每个工作节点的磁盘（GB） |
| `VM_NET_BASE` | `192.168.111` | 网络前缀（仅 KVM） |
| `RENET_DATA_DIR` | 主目录中的一个隐藏文件夹 | 虚拟机磁盘和配置的位置 |

## 故障排除

给任何命令加上 `--debug` 可获得详细输出。

- **KVM 不可用：** 检查 `/dev/kvm` 是否存在，在固件中启用虚拟化，并用 `modprobe` 加载 `kvm_intel` 或 `kvm_amd`。
- **libvirtd 未运行：** `sudo systemctl enable --now libvirtd`。
- **macOS 上缺少 QEMU：** `brew install qemu cdrtools`。
- **虚拟机无法启动：** 检查存放虚拟机磁盘的那块磁盘（默认是主目录所在的磁盘）的可用空间，运行 `rdc ops check`，然后 `rdc ops down` 和 `rdc ops up --force`。

## 相关内容

- [要求](/zh/docs/requirements)
- [CLI 与服务器代理](/zh/docs/cli-and-server-agent)
- [Kubernetes 集群](/zh/docs/kubernetes-clusters)
