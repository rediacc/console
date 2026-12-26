---
title: "雲端佈建"
description: "從 rdc CLI 在雲端供應商建立與銷毀伺服器，包含伺服器建置與代理伺服器設定。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: zh-Hant
sourceHash: "c11ae943b94e8040"
---

# 雲端佈建

不必手動建立伺服器：只要註冊一次雲端供應商，`rdc machine provision` 就會建立虛擬機器、註冊並完成建置。佈建透過 [OpenTofu](https://opentofu.org/) 執行，工作站上必須先安裝它。

## 準備

1. 從 [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/) 安裝 OpenTofu。
2. 在設定檔中註冊 SSH 金鑰，讓新伺服器信任它：

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. 將供應商的 API 權杖匯出到環境變數。權杖絕不透過命令列傳遞。

## 新增供應商

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| 選項 | 說明 |
|--------|-------------|
| `--provider <source>` | 已知的供應商，例如 `linode/linode` 或 `hetznercloud/hcloud`。僅少數經過測試。AWS、Azure 與 Google Cloud 的設定尚未測試 |
| `--source <source>` | 自訂供應商的 OpenTofu 來源，搭配 `--resource`、`--ipv4-output` 與 `--ssh-key-attr` 進行對應 |
| `--token-env <var>` | 存放 API 權杖的環境變數 |
| `--region <region>`、`--type <type>`、`--image <image>` | 新機器的預設值 |
| `--ssh-user <user>` | SSH 使用者，預設為 `root` |

`--provider` 或 `--source` 必須擇一提供。`rdc provider list` 顯示已註冊的供應商，`rdc provider remove <name>` 刪除其中一個。

## 佈建機器

```bash
rdc machine provision prod-2 --provider my-linode
```

此指令會：

1. 建立虛擬機器。
2. 等待 SSH 可連線。
3. 在設定檔中註冊機器。
4. 安裝 Rediacc 代理程式及其相依套件。
5. 設定代理伺服器與 DNS；除非提供 `--base-domain`，否則沿用同組其他機器的基礎網域。

`--region`、`--type` 與 `--image` 可針對單一機器覆寫供應商預設值。`--no-infra` 略過代理伺服器與 DNS 步驟，`--debug` 印出詳細輸出。

## 解除機器佈建

```bash
rdc machine deprovision prod-2
```

此指令會銷毀虛擬機器並從設定檔中移除。除非加上 `--force`，否則會要求確認，且只適用於以 `machine provision` 建立的機器。`--archive-repos` 會封存放在該機器上的儲存庫設定項目，認證資訊會保留且可還原。

此指令會先列出機器上的儲存庫。只要其中有一個未在目前的設定檔中指名，或無法讀取清單，指令就會遭拒絕，加上 `--force` 也一樣，因為另一個設定檔的儲存庫會因此遺失。已經不存在或不再回應的機器，請用 `rdc machine remove prod-2` 從設定檔中移除，這個指令不會銷毀任何東西。仍然存在的伺服器，再到供應商處刪除。

## 相關內容

- [機器建置](/zh-Hant/docs/setup)：適用於手動建立的伺服器
- [公開流量設定](/zh-Hant/docs/setup-infrastructure)：代理伺服器與 DNS 步驟
- [備份與還原](/zh-Hant/docs/backup-restore)：在解除佈建前保護儲存庫
