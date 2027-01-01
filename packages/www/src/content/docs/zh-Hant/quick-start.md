---
title: 快速入門
description: 安裝 rdc、新增伺服器，並在加密儲存庫中執行容器化服務。
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: zh-Hant
sourceHash: "221846a8e7bff970"
---

# 快速入門

Rediacc 在客戶自己的伺服器上執行加密、隔離的容器環境。一個儲存庫是磁碟上的一個加密檔案；掛載後，它成為一個資料夾，擁有自己的 Docker 常駐程式與應用程式資料。本頁帶您從全新的工作站，到執行中的服務及其分叉。

過程中用到兩個工具。`rdc` 是工作站上的 CLI。Rediacc 代理程式在伺服器上執行，由 `rdc machine setup` 安裝，因此不需在伺服器上手動安裝任何東西。

## 安裝 CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` 檢查工具鏈與 SSH 金鑰。Windows、套件管理工具與 Docker 的安裝方式請參閱[安裝](/zh-Hant/docs/installation)；伺服器需求請參閱[系統需求](/zh-Hant/docs/requirements)。

## 提供 SSH 金鑰給 rdc

伺服器必須信任工作站的公開金鑰。

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## 新增並建置伺服器

如果您有帳戶，請在新增伺服器之前先執行 `rdc auth login`，再執行 [`rdc vault enable`](/zh-Hant/docs/config-storage-sync)。之後，帳戶入口網站會列出這台電腦的伺服器與應用程式。

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

建置時會掃描主機金鑰、安裝 Rediacc 代理程式，並建立加密的資料儲存區。選項請參閱[機器建置](/zh-Hant/docs/setup)。

## 建立並啟動儲存庫

1. 建立一個 2 GB 的儲存庫。儲存庫會隨即掛載，其 Docker 常駐程式也會啟動：

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. 列出範本並套用一個。儲存庫需要 `docker-compose.yml` 與 `Rediaccfile`，才能啟動任何東西：

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. 啟動服務，然後檢查狀態：

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` 會在需要時掛載儲存庫。

## 在儲存庫內工作

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code 與終端機會在儲存庫沙箱內開啟，其中 `docker ps` 只列出這個儲存庫的容器。通道則將容器連接埠轉送到 `localhost`。檔案傳輸與更多選項請參閱[工具](/zh-Hant/docs/tools)。

## 分叉儲存庫

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

分叉是與原始儲存庫共用未變更資料的隔離副本，因此不論儲存庫多大，數秒內即可使用。您可以在分叉中安全地測試遷移或升級。刪除分叉不會影響原始儲存庫。

## 備份與移動

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

快照送往區塊儲存區，需要帳戶伺服器與已授權的儲存庫。`repo push` 將儲存庫複製到另一台機器。排程、保留與還原請參閱[備份與還原](/zh-Hant/docs/backup-restore)。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)：調整大小、分叉與提升
- [服務](/zh-Hant/docs/services)：Rediaccfile
- [網路](/zh-Hant/docs/networking)：網域與 TLS
- [架構](/zh-Hant/docs/architecture)：隔離模型
- [遷移指南](/zh-Hant/docs/migration)：移入現有專案
- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)：第一次正式部署前必讀
- [疑難排解](/zh-Hant/docs/troubleshooting)
