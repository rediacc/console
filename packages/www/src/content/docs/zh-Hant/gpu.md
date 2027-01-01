---
title: "GPU"
description: "透過 CDI 裝置授予讓儲存庫存取 GPU：列出機器的 GPU、授予與撤銷裝置、獨占保留一張卡，以及在 WSL 上執行。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: zh-Hant
sourceHash: "caa11265c095095e"
---

# GPU

儲存庫只能透過**裝置授予**存取 GPU。機器將其 GPU 以具名裝置發布，由操作人員授予儲存庫可使用的名稱。沒有授予的儲存庫得不到任何 GPU；即使父儲存庫有授予，[分叉](/zh-Hant/docs/repositories)一開始也沒有任何授予。

裝置名稱遵循 Docker 25 及更新版本使用的 Container Device Interface（CDI），格式為 `<vendor>/<class>=<device>`，例如 `nvidia.com/gpu=all`。

## 授予的運作方式

每個儲存庫執行自己的 Docker 常駐程式，它拒絕任何將硬體附加到容器的方式，因此傳給 `docker run` 的旗標無法存取 GPU。授予是唯一的途徑。

- 一項授予只指定一個裝置：`nvidia.com/gpu=all` 只允許這個名稱，不包含 `nvidia.com/gpu=0`。
- 在下一次 Docker 請求時生效，不需重新啟動常駐程式。
- 拼錯的名稱在寫入授予時就會遭拒絕。
- 分叉與副本需要各自的授予。

## 建置機器

`rdc machine setup <machine>` 會偵測機器的 GPU。偵測到 NVIDIA GPU 時，建置也會安裝 NVIDIA Container Toolkit 並發布其裝置，且每次建置都會重新整理，使其跟上驅動程式的變更。

裝置名稱：

- NVIDIA：`nvidia.com/gpu=all`，以及每張卡各一個名稱。
- 任何 render 節點，主機上不需廠商軟體：`rediacc.io/dri=renderD128`。
- AMD：每張卡為 `rediacc.io/amd=gpu0`，或使用 `all`。AMD 運算需要容器映像檔內含 ROCm 函式庫。

## 列出、授予與撤銷

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` 顯示每張 GPU 的名稱、驅動程式版本、記憶體與平台（原生或 WSL）、所有可授予的裝置名稱，以及持有各名稱的儲存庫。加上 `-o json` 可取得完整清單。`grant` 與 `revoke` 都可以用不同的 `--device` 值重複執行。

授予之後，在該儲存庫中執行 `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` 即可運作。沒有授予時會遭拒絕，訊息會指出缺少的授予。已撤銷的裝置仍會保留在已持有它的容器上，直到這些容器重新啟動。

## 獨占授予

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

獨占授予為單一儲存庫保留裝置：若另一個儲存庫持有該名稱，獨占授予會遭拒絕；在它有效期間，之後對該名稱的授予也會遭拒絕。這是保留，不是排程器，因此獲授予儲存庫內的容器仍共用這張卡。

## Rediaccfile 中的主機工具

在 `up()` 或 `down()` 中呼叫 `nvidia-smi` 這類主機工具，使用的是同一項授予。沒有授予時，工具會因缺少裝置而失敗，紀錄會指出授予指令。需要裝置以外資源的工具，需要路徑授予，請參閱[權限](/zh-Hant/docs/services-privileges)。

## 仍會遭拒絕的寫法

`docker run --gpus all`、`runtime: nvidia`、`gpus: all`、`deploy.resources.reservations.devices`、原始的 `/dev/dri` 或 `/dev/kfd` 裝置、`/dev` 底下的繫結掛載以及裝置 cgroup 規則，不論是否已授予，一律拒絕。請改用 CDI 名稱（`--device nvidia.com/gpu=all`、compose 中的 `devices:`，或 `rediacc.io/dri=renderD128`）。帶 `video` 或 `render` 的 `group_add` 會被接受，但不授予任何東西。

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

在 WSL2 上，GPU 由 Windows 驅動程式提供。機器回報其平台為 `wsl`，建置會以 WSL 形式發布 NVIDIA 裝置。Windows 上的驅動程式更新會在下次執行 `rdc machine setup` 時生效。授予、列出與撤銷的操作與原生機器相同。

## 相關內容

- [權限與能力](/zh-Hant/docs/services-privileges)
- [服務](/zh-Hant/docs/services)
- [儲存庫](/zh-Hant/docs/repositories)
