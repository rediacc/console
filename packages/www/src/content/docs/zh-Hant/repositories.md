---
title: "儲存庫"
description: "在遠端機器上建立、掛載、列出、分叉與刪除加密儲存庫。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: zh-Hant
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 儲存庫

儲存庫是遠端機器上一個加密且隔離的單元，有自己的金鑰，金鑰保存在客戶的設定檔中。掛載後，它提供應用程式資料專用的隔離檔案系統、與主機分開的專屬 Docker 常駐程式，以及私有網路範圍，每個服務各有自己的位址。

## 建立儲存庫

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` 與 `--size`（例如 `5G` 或 `50G`）為必填。指令會產生儲存庫的值，包括：

- **儲存庫 GUID**：在機器上識別該儲存庫。
- **磁碟金鑰**：開啟儲存庫磁碟及其備份的通關密語。它保存在客戶的設定檔中的 `credential` 欄位，不會儲存在機器上。

> **請妥善保存磁碟金鑰。** 磁碟金鑰遺失後，資料將無法復原。

## 掛載與卸載

掛載是部署的一部分：`rdc repo up` 會解密並掛載儲存庫，然後執行其 Rediaccfile。沒有另外的掛載指令。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

此版本不接受 `--checkpoint`。應用程式會從自己的磁碟啟動。啟動與停止服務請參閱[服務](/zh-Hant/docs/services)。

## 查看狀態與清單

```bash
rdc repo status my-app
rdc repo list -m server-1
```

清單會顯示 `Type` 欄：

| 類型 | 意義 |
|---|---|
| `grand` | 頂層儲存庫 |
| `fork` | 另一個儲存庫的分叉 |
| `unknown` | CLI 無法分類該儲存庫，通常是中斷作業的殘留 |

請用 [`rdc machine prune --prune-unknown`](/zh-Hant/docs/pruning#delete-unknown-images-with---prune-unknown) 清理未知項目。

## 分叉

分叉是一個全新且獨立的儲存庫，有自己的 GUID 與網路範圍。它與父儲存庫共用未變更的資料，因此不論大小，幾秒內即可就緒，只有在內容變更時才占用額外的磁碟空間。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- 分叉一開始帶有父儲存庫的磁碟金鑰與資料，包括存在檔案中的認證資訊。請參閱 [Rediacc 不會隔離的部分](/zh-Hant/docs/ai-agents-safety#what-rediacc-does-not-isolate)。
- 機密、GPU 權限與特殊權限不會複製。分叉啟動時不帶這些項目。請參閱[儲存庫機密](/zh-Hant/docs/repositories-secrets)。
- `--no-wait` 在容器啟動後即返回。以 `rdc machine status <machine> --containers` 追蹤進度。

若要像 git 提交一樣凍結、命名與合併分叉，請參閱[類 Git 分支管理](/zh-Hant/docs/repo-branching)。

## 修正擁有權

從工作站上傳的檔案會保留本機使用者的擁有權。請將它們交給通用的 `rediacc` 使用者：

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` 可指定其他擁有者。`--root-owned` 將 root 擁有的檔案交給該擁有者，可用 `--dry-run` 預覽，用 `--undo` 復原。使用時機請參閱[遷移指南](/zh-Hant/docs/migration)。

## 驗證與套用範本

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` 檢查檔案系統完整性。`template list` 顯示可用的範本。

## 刪除

```bash
rdc repo delete my-app
```

應用程式會停止，其機器會將磁碟保留至少 7 天。在那之前，可以將它連同資料、機密與雲端備份一起救回：

```bash
rdc repo deleted list
rdc repo undelete my-app
```

分叉會立即刪除，其資料無法救回。人也可以在終端機使用 `--now` 立即刪除應用程式。AI 代理程式則不能。

加上 `--dry-run` 可預覽。使用 `--now` 時，加上 `--purge-backups` 則讓其雲端備份在[延遲刪除期間](/zh-Hant/docs/backup-restore-retention#delayed-destruction)（預設 7 天）之後刪除，而非等它到期。

## 相關內容

- [儲存庫的儲存空間與容量](/zh-Hant/docs/repositories-storage)：調整大小、修剪與自動成長
- [儲存庫的資源限制](/zh-Hant/docs/repositories-limits)：記憶體、CPU、I/O 與 RAM 磁碟區
- [儲存庫機密](/zh-Hant/docs/repositories-secrets)：部署時的認證資訊
- [遷移儲存庫](/zh-Hant/docs/repositories-migrate)：遷移過程與清理
- [服務](/zh-Hant/docs/services)
