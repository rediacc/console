---
title: 設定檔結構
description: CLI 設定檔、各區段存放的內容，以及如何安全地編輯
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: zh-Hant
sourceHash: "498de775a1d24bed"
---

# 設定檔結構

每個設定檔都是 `~/.config/rediacc/` 中的一個 JSON 檔案。預設為 `rediacc.json`，具名設定檔則以其名稱作為檔名（`production.json`）。欄位依用途分組，最上層的 `schemaVersion`（目前為 `3`）讓 CLI 能拒絕它無法理解的檔案。

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## 區段

| 區段 | 內容 |
|---|---|
| `id`、`version` | 固定的 UUID，以及每次變更就遞增的計數器，用於偵測設定檔儲存區中的同時編輯 |
| `defaults` | 非敏感的預設值，例如 `machine`、`language` 與 `universalUser` |
| `credentials` | SSH 金鑰組與已知主機，以及 DNS API 權杖 |
| `resources.machines` | 各機器的 SSH 連線資訊 |
| `resources.repositories` | 各儲存庫的 GUID 與磁碟金鑰 |
| `resources.backupStrategies` | 排程、模式、保留期限與目的地 |
| `infra` | 憑證與 DNS 設定 |
| `encryption.mode` | `plaintext`（預設）或 `master-password` |
| `remote` | 只有在設定檔同步到[加密設定檔儲存區](/zh-Hant/docs/config-storage)時才存在 |

使用 `master-password` 時，每個機密會個別加密，且只有當指令需要讀取機密時才會出現提示，因此 `rdc machine list` 從不詢問。

## 安全地編輯

建議使用 CLI，而非文字編輯器。

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` 變更單一值。敏感欄位需要 `--current`，用來證明您知道舊值。
- 機密絕不寫在命令列上。`-` 會從 stdin 讀取機密，使它不會出現在 shell 歷史紀錄與處理程序清單中。一次呼叫只讀取一個值，因此先用 `config field unset` 移除舊值，接著用 `--current null` 表明目前沒有值。不是機密的值（例如連接埠）可以留在命令列上。
- `config edit` 開啟供人使用的已遮蔽機密的編輯器。`--dump` 輸出唯讀副本，可安全供指令稿與代理程式使用。
- `config audit` 列出每一次變更、拒絕與顯示機密。

此檔案存有 SSH 金鑰、磁碟金鑰與權杖，因此以 `0600` 權限寫入。切勿分享或提交此檔案。敏感欄位[預設會被遮蔽](/zh-Hant/docs/ai-agents-safety)，只有在互動式終端機上使用 `--reveal` 時才會以明文顯示。

## 同步的設定檔

同步的設定檔只傳送加密內容，而伺服器會拒絕以下寫入：未證明舊值就試圖變更敏感值，或移除受保護的欄位。請參閱[設定檔儲存空間的安全性](/zh-Hant/docs/config-storage-security)與[安全模型](/zh-Hant/docs/security-model)。

## 相關內容

- [架構](/zh-Hant/docs/architecture)
- [設定檔儲存空間](/zh-Hant/docs/config-storage)
- [設定檔儲存空間的註冊與同步](/zh-Hant/docs/config-storage-sync)
