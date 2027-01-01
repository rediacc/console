---
title: "機器建置"
description: "建立設定檔、註冊伺服器，並完成佈建以存放加密儲存庫。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: zh-Hant
sourceHash: "af09c2e52c2868a8"
---

# 機器建置

機器是存放並執行儲存庫的伺服器。建置一台只需三個指令：建立設定檔、註冊伺服器、佈建伺服器。公開流量、儲存後端與雲端佈建為選用項目，各有專屬頁面說明。

## 建立設定檔

設定檔是一個具名檔案，保存 SSH 設定、機器與儲存庫對應。它儲存在 `~/.config/rediacc/<name>.json`；預設設定檔為 `rediacc.json`，第一次使用時自動建立。

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

之後若要更換金鑰，請執行 `rdc config ssh set --key <path>`。

## 新增機器

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| 選項 | 說明 |
|--------|-------------|
| `--ip <address>` | 伺服器的 IP 位址或主機名稱 |
| `--user <username>` | SSH 使用者，需具備 `sudo` 權限 |
| `--port <port>` | SSH 連接埠，預設 `22` |

此指令會擷取伺服器的 SSH 主機金鑰。伺服器重新安裝後，請用 `rdc machine scan-keys server-1` 更新。用 `rdc machine list` 列出已註冊的機器。

## 佈建機器

```bash
rdc machine setup server-1
```

此指令會安裝版本相符的 Rediacc 代理程式、Docker、containerd 與磁碟加密工具，建立 `rediacc` 系統使用者，並準備存放加密儲存庫的資料儲存區。重複執行是安全的。

| 選項 | 說明 |
|--------|-------------|
| `--datastore-path <path>` | 伺服器上的資料儲存區目錄，預設 `/mnt/rediacc` |
| `--datastore-size <size>` | 要配置的磁碟比例，預設 `95%`；也接受 `50G` 或 `1T` |
| `--offline` | 實體隔離建置：不呼叫套件管理工具，因此 Docker 及其工具必須事先安裝 |
| `--no-converge` | 不重新啟動仍使用舊版執行環境配置的儲存庫常駐程式 |
| `--debug` | 詳細輸出 |

資料儲存區的後端與大小調整請參閱[資料儲存區](/zh-Hant/docs/setup-datastore)。

## 驗證連線

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

第一行會透過 SSH 執行一個指令。`rdc doctor` 檢查本機工具鏈、SSH 金鑰與設定檔。失敗情況的說明請參閱[疑難排解](/zh-Hant/docs/troubleshooting)。

## 基礎架構設定

要接收公開流量的機器需要基礎網域、公開位址與 TLS 聯絡人。以 `rdc machine infra set` 設定，再以 `rdc machine infra push` 推送。選項與 DNS 行為請參閱[公開流量設定](/zh-Hant/docs/setup-infrastructure)。

## 多個設定檔

每個環境使用一個設定檔，並在任何指令上以 `--config` 選擇：

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` 輸出目前使用中的設定檔。環境變數 `REDIACC_CONFIG` 可為整個 shell 選擇設定檔。

## 相關內容

- [資料儲存區](/zh-Hant/docs/setup-datastore)：本機與 Ceph 儲存
- [公開流量設定](/zh-Hant/docs/setup-infrastructure)：網域、TLS 與 DNS
- [雲端佈建](/zh-Hant/docs/setup-cloud-provisioning)：透過供應商建立伺服器
- [系統需求](/zh-Hant/docs/requirements)：支援的伺服器作業系統
- [儲存庫](/zh-Hant/docs/repositories)：下一步
