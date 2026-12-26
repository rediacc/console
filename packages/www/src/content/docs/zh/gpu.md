---
title: "GPU"
description: "通过 CDI 设备授权让仓库访问 GPU：列出机器的 GPU，授予和撤销设备，独占预留一张卡，以及在 WSL 上运行。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: zh
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

仓库只能通过**设备授权**访问 GPU。机器会把它的 GPU 发布为具名设备，运维人员再把可以使用的名称授予仓库。没有授权的仓库得不到 GPU，[分叉](/zh/docs/repositories)即使其父仓库有授权，也是从没有授权开始的。

设备名称遵循 Docker 25 及更高版本使用的容器设备接口（CDI），格式为 `<vendor>/<class>=<device>`，例如 `nvidia.com/gpu=all`。

## 授权如何工作

每个仓库运行自己的 Docker 守护进程，它会拒绝一切把硬件挂载到容器的方式，所以传给 `docker run` 的参数无法访问 GPU。授权是唯一的入口。

- 一个授权只指明一个设备：`nvidia.com/gpu=all` 只允许这个名称，不允许 `nvidia.com/gpu=0`。
- 它在下一个 Docker 请求时生效，无需重启守护进程。
- 拼写错误的名称在写入授权时就会被拒绝。
- 分叉和副本需要各自的授权。

## 设置机器

`rdc machine setup <machine>` 会检测机器的 GPU。存在 NVIDIA GPU 时，设置还会安装 NVIDIA Container Toolkit 并发布其设备，每次设置都会刷新它们，使其跟随驱动的变化。

设备名称：

- NVIDIA：`nvidia.com/gpu=all`，以及每张卡一个名称。
- 任何渲染节点，主机上无需厂商软件：`rediacc.io/dri=renderD128`。
- AMD：每张卡一个 `rediacc.io/amd=gpu0`，或 `all`。AMD 计算需要容器镜像内有 ROCm 库。

## 列出、授予和撤销

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` 会显示每个 GPU 的名称、驱动版本、显存和平台（原生或 WSL）、所有可以授予的设备名称，以及持有每个设备的仓库。加上 `-o json` 可获得完整清单。`grant` 和 `revoke` 都可以用不同的 `--device` 值重复使用。

授权之后，`docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` 就能在该仓库中运行。没有授权时它会被拒绝，提示信息会指出缺少的授权。被撤销的设备会继续留在已经持有它的容器中，直到这些容器重启。

## 独占授权

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

独占授权会为一个仓库预留一个设备：当另一个仓库持有该名称时会被拒绝，在它存续期间，之后对该名称的授权也会被拒绝。它是预留，而不是调度器，所以被授权仓库内的容器仍然共享这张卡。

## Rediaccfile 中的主机工具

在 `up()` 或 `down()` 中调用的 `nvidia-smi` 等主机工具使用同样的授权。没有授权时，工具会因缺少设备而失败，日志会指出授权命令。需要的不只是设备的工具，则需要路径授权，参见[权限](/zh/docs/services-privileges)。

## 仍被拒绝的写法

`docker run --gpus all`、`runtime: nvidia`、`gpus: all`、`deploy.resources.reservations.devices`、原始的 `/dev/dri` 或 `/dev/kfd` 设备、`/dev` 下的绑定挂载以及设备 cgroup 规则，无论是否授权都会被拒绝。请改用 CDI 名称（`--device nvidia.com/gpu=all`，或 compose 中的 `devices:`，或 `rediacc.io/dri=renderD128`）。带 `video` 或 `render` 的 `group_add` 会被接受，但不授予任何权限。

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

在 WSL2 上，由 Windows 驱动提供 GPU。机器会把其平台报告为 `wsl`，设置会以 WSL 形式发布 NVIDIA 设备。Windows 上的驱动更新会在下次运行 `rdc machine setup` 时被识别。授予、列出和撤销的用法与原生机器相同。

## 相关内容

- [权限与能力](/zh/docs/services-privileges)
- [服务](/zh/docs/services)
- [仓库](/zh/docs/repositories)
