---
title: 支援的系統與檢查點限制
description: 支援的作業系統、核心需求，以及檢查點與還原的限制條件。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: zh-Hant
sourceHash: "1915c8ae616f4a08"
---

# 支援的系統與檢查點限制

遠端機器必須執行下列經 CI 測試的系統之一，且核心版本為 **6.1 以上**。建置時會拒絕較舊的核心，並顯示明確的錯誤。此清單與[系統需求](/zh-Hant/docs/requirements)一致。

## 支援的作業系統

| 作業系統 | 最低版本 | 預設核心 |
|---|---|---|
| Ubuntu | 24.04 LTS（建議） | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

核心 6.1 帶來對大型資料儲存區很重要的儲存功能改進，且是分隔儲存庫的網路隔離所必需。不支援 Rocky Linux 10 與 RHEL 10，因為其原廠核心未附 Rediacc 所需的儲存模組。Oracle Linux 10 可以使用，因為其 Unbreakable Enterprise Kernel 包含該模組。

這五種系統都提供 Rediacc 需要的核心功能，包括 cgroups v2。Landlock 為必要項目：當沙箱檢查未回報可用時，Rediacc 會拒絕以儲存庫金鑰進行的 shell 與傳輸。其中四種系統預設啟用 Landlock。Oracle Linux 10 需要將它加入開機的 `lsm=` 清單。請參閱[系統需求](/zh-Hant/docs/requirements)。

## 檢查點與還原的限制

使用 CRIU 的即時遷移有下列限制：

- **須自行啟用。** 只有標記 `rediacc.checkpoint=true` 的容器會建立檢查點。資料庫與無狀態服務在還原時會從頭啟動。
- **核心。** 兩台機器都需要 Linux 6.1 以上。
- **主機網路。** 使用自訂網路設定的容器無法建立檢查點。
- **記憶體。** 檢查點大小等同處理程序的常駐記憶體。快取 4 GB 的處理程序會產生 4 GB 的檢查點。
- **TCP 連線。** 不保留作用中的連線。還原後的處理程序會看到已關閉的 socket，必須重新連線。
- **同一台機器的即時分叉。** 父儲存庫執行中時，可先執行 `rdc repo fork <name> --tag <tag> --checkpoint` 再執行 `rdc repo up`。還原的處理程序會從父儲存庫的位址重新導向到分叉自己的位址，但第一次重複使用還原的 TCP 連線仍會失敗。

## 相關內容

- [系統需求](/zh-Hant/docs/requirements)
- [限制與配額](/zh-Hant/docs/limits)
