---
title: 架構
description: Rediacc 為每個儲存庫提供什麼：CLI 與伺服器代理程式、每個儲存庫各自隔離的 Docker 常駐程式與加密，以及設定的存放位置
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: zh-Hant
sourceHash: "0044f3aacab2aaa9"
---

# 架構

Rediacc 由兩部分組成，彼此透過 SSH 溝通：操作人員工作站上的 `rdc` CLI，以及每台伺服器上的 Rediacc 代理程式。本頁說明兩者如何分工、每個儲存庫獲得哪些隔離，以及設定存放在哪裡。

## 完整堆疊

流量從網際網路經由反向代理進入伺服器上的儲存庫。每個儲存庫都是獨立隔離的單位：

- **自己的 Docker 常駐程式。** 容器、映像檔、網路與磁碟區只屬於一個儲存庫。
- **自己的私有網路範圍。** 每個服務有自己的位址，不同儲存庫的容器彼此無法連線。
- **自己的加密金鑰。** 儲存庫經靜態加密，金鑰保存在客戶的設定檔中。

反向代理（Traefik）會探索所有儲存庫中執行中的容器，並將公開流量導向它們，不需手動設定代理伺服器。請參閱[網路](/zh-Hant/docs/networking)。

## 兩個工具

- **rdc** 可在 macOS、Linux 或 Windows 上執行。它讀取本機設定檔，透過 SSH 連到伺服器，並驅動 Rediacc 代理程式。
- **Rediacc 代理程式**以 root 權限在伺服器上執行。它管理加密的儲存庫、其 Docker 常駐程式、服務編排與反向代理。`rdc` 會安裝它並保持更新。

每個 `rdc` 指令都透過 SSH 完成工作，因此不需要手動 SSH 登入。兩部分的分工原則請參閱 [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)。本機測試叢集請參閱[實驗用虛擬機器](/zh-Hant/docs/experimental-vms)。

## rediacc 使用者

`rdc machine setup` 會建立系統使用者 `rediacc`，它擁有儲存庫檔案並執行 Rediaccfile 函式。沒有人以這個使用者登入。`rdc` 以設定的 SSH 使用者（例如 `deploy`）連線，儲存庫的工作則以 `rediacc` 身分執行。

1. SSH 使用者需要 `sudo` 權限。
2. 不論由哪個 SSH 使用者管理，所有儲存庫資料都屬於 `rediacc`。
3. Rediaccfile 中的 `up()` 與 `down()` 以 `rediacc` 身分執行。

## Docker 隔離

儲存庫啟動時，會取得專屬的 Docker 常駐程式：

- 不同儲存庫的容器彼此看不到。
- 每個儲存庫有自己的映像檔快取、網路與磁碟區。
- 主機本身的 Docker 常駐程式（如果有）保持獨立。

Rediaccfile 函式與儲存庫 shell 會自動連到正確的常駐程式，`DOCKER_HOST` 已經設定好。常駐程式的資料位於加密的儲存庫內，因此與主機及其他儲存庫隔離。

AI 代理程式以 `rdc term connect <repo>` 進入儲存庫時，也受到相同的隔離：一個無特權的 `rediacc` 工作階段，限制在該儲存庫及其唯一的常駐程式內。「先分叉」的工作流程讓每項任務都有自己的分叉，因此代理程式絕不會碰到主儲存庫（正式環境）。請參閱 [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)。

## 設定檔結構

所有 CLI 狀態都存放在 `~/.config/rediacc/` 下的一個 JSON 檔案中，例如 `rediacc.json`。預設設定檔在首次使用時建立，`rdc config init <name>` 可建立具名設定檔。直接 SSH 連線不需要任何外部服務。選用的[加密設定檔同步](/zh-Hant/docs/config-storage)會為每個團隊儲存同一個檔案。其區段與安全編輯方式請參閱[設定檔結構](/zh-Hant/docs/architecture-config)。

## 更多說明

- [儲存空間與加密](/zh-Hant/docs/architecture-storage)：加密儲存庫、儲存後端與 Kubernetes 儲存庫
- [設定檔結構](/zh-Hant/docs/architecture-config)：設定檔及其編輯方式

## 相關內容

- [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)
- [伺服器參考](/zh-Hant/docs/server-reference)
- [安全模型](/zh-Hant/docs/security-model)
