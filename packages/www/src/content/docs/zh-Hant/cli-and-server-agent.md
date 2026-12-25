---
title: "CLI 與伺服器代理程式"
description: "哪些在工作站上執行、哪些在伺服器上執行，以及為什麼日常工作只需要 rdc。"
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: zh-Hant
sourceHash: "fc35718b4066450d"
---

# CLI 與伺服器代理程式

Rediacc 有兩個部分。`rdc` CLI 在工作站上執行，Rediacc 代理程式在每台伺服器上執行。只有 `rdc` 需要手動安裝。所有工作都從 `rdc` 啟動。

| | rdc | Rediacc 代理程式 |
|---|-----|-------|
| **執行位置** | 工作站 | 每台伺服器 |
| **連線方式** | SSH | 接收來自 `rdc` 的工作 |
| **使用者** | 所有人 | 由 `rdc` 驅動，無需手動操作 |
| **安裝** | 手動安裝 | 由 `rdc` 安裝並保持最新 |

> 日常工作完全在 `rdc` 中進行。

## 兩者如何協同運作

每個 `rdc` 指令都會從工作站完成全部步驟：

1. 讀取本機設定檔（`~/.config/rediacc/rediacc.json`）
2. 透過 SSH 連接伺服器
3. 若需要較新版本，更新伺服器上的 Rediacc 代理程式
4. 在伺服器上執行操作
5. 將結果傳回終端機

整個流程不需要手動開啟 SSH 工作階段，也不需要在伺服器端另行安裝。

## 一般工作使用 `rdc`

所有常見工作都透過工作站上的 `rdc` 完成：

```bash
# 建置新伺服器
rdc machine setup server-1

# 建立並啟動儲存庫
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# 停止儲存庫
rdc repo down my-app

# 檢查機器健康狀態
rdc machine health server-1
```

完整教學請參閱[快速入門](/zh-Hant/docs/quick-start)。

若要在伺服器上使用互動式 shell，請執行 `rdc term connect server-1`。少數直接在伺服器上執行的指令（例如工作站無法連線時的緊急復原）列於[伺服器參考](/zh-Hant/docs/server-reference)。這些指令需要 root 權限（`sudo`）。

## 實驗性功能：`rdc ops`（本機 VM）

`rdc ops` 在工作站上管理本機 VM 叢集：

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> 透過本機配接器執行。

這些指令在本機執行，不透過 SSH。完整說明請參閱[實驗用虛擬機器](/zh-Hant/docs/experimental-vms)。

## Rediaccfile 注意事項

`Rediaccfile` 以 `renet compose -- ...`（Rediacc 代理程式的指令）啟動與停止其服務。Rediaccfile 函式在伺服器上執行，而伺服器已安裝該代理程式，因此同一個檔案在每台機器上都能運作。

在工作站上，請以 `rdc repo up` 與 `rdc repo down` 啟動和停止工作負載。
