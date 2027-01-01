---
title: "實驗用虛擬機器"
description: "用 rdc ops 建立供開發與測試使用的本機虛擬機器叢集。"
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: zh-Hant
sourceHash: "5b77a05c88b42191"
---

# 實驗用虛擬機器

`rdc ops` 在工作站上建立一個小型虛擬機器叢集。它不需要雲端供應商，使用的基礎架構與 CI 中的整合測試相同。常見用途是在隔離環境中試用平台、偵錯儲存庫設定，以及在本機執行測試。

## 平台支援

| 平台 | 後端 | 狀態 |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | 已在 CI 測試 |
| macOS Intel | QEMU 搭配 HVF | 已在 CI 測試 |
| Linux ARM64 | KVM (libvirt) | 支援，未在 CI 測試 |
| macOS Apple Silicon | QEMU 搭配 HVF | 支援，未在 CI 測試 |
| Windows | Hyper-V | 規劃中 |

KVM 虛擬機器使用橋接網路，取得 `192.168.111.x` 上的直接 IP。在 macOS 上，QEMU 使用使用者模式網路，SSH 透過轉送的 localhost 連接埠連線。

## 建置

1. 安裝必要元件，或依照下方的手動步驟：

   ```bash
   rdc ops setup
   ```

   Linux 手動安裝：`sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`，接著 `sudo systemctl enable --now libvirtd`。macOS：`brew install qemu cdrtools`。

2. 驗證安裝。指令會回報每項必要元件通過或失敗：

   ```bash
   rdc ops check
   ```

## 建立與使用叢集

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

完整的 `rdc ops up` 會建立橋接節點（ID 1）與兩個工作節點（ID 11 和 12）。`--basic` 只建立橋接節點和第一個工作節點。

## `rdc ops up` 的選項

| 選項 | 作用 |
|---|---|
| `--basic` | 橋接節點與一個工作節點 |
| `--lite` | 略過虛擬機器佈建，只設定 SSH 金鑰 |
| `--force` | 重新建立現有虛擬機器 |
| `--parallel` | 平行佈建虛擬機器 |
| `--skip-orchestration` | 只建立虛擬機器，不含 Rediacc 服務 |
| `--backend <kvm\|qemu>` | 覆寫偵測到的後端 |
| `--os <name>` | 作業系統映像檔，預設 `ubuntu-24.04` |
| `--debug` | 詳細輸出 |

## 虛擬機器大小

橋接節點有 1 個 CPU、1024 MB RAM 與 8 GB 磁碟。工作節點預設為 2 個 CPU、4096 MB 與 16 GB。下列變數可覆寫工作節點大小：

| 變數 | 預設值 | 意義 |
|---|---|---|
| `VM_CPU` | 2 | 每個工作節點的 CPU 核心數 |
| `VM_RAM` | 4096 | 每個工作節點的 RAM（MB） |
| `VM_DSK` | 16 | 每個工作節點的磁碟（GB） |
| `VM_NET_BASE` | `192.168.111` | 網路前置碼（僅限 KVM） |
| `RENET_DATA_DIR` | 家目錄中的一個隱藏資料夾 | 虛擬機器磁碟與設定的位置 |

## 疑難排解

在任何指令加上 `--debug` 即可取得詳細輸出。

- **KVM 無法使用：** 確認 `/dev/kvm` 存在、在韌體中啟用虛擬化，並用 `modprobe` 載入 `kvm_intel` 或 `kvm_amd`。
- **libvirtd 未執行：** `sudo systemctl enable --now libvirtd`。
- **macOS 缺少 QEMU：** `brew install qemu cdrtools`。
- **虛擬機器無法啟動：** 檢查存放虛擬機器磁碟的磁碟（預設為家目錄所在的磁碟）的可用空間，執行 `rdc ops check`，接著執行 `rdc ops down` 與 `rdc ops up --force`。

## 相關內容

- [系統需求](/zh-Hant/docs/requirements)
- [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)
- [Kubernetes 叢集](/zh-Hant/docs/kubernetes-clusters)
