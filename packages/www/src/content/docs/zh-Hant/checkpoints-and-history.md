---
title: "檢查點與歷史"
description: "檢查點儲存了什麼、如何讀取歷史與變更、如何在新副本上回到過去，以及每個檢查點在您的方案中會耗用多少額度。"
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: zh-Hant
sourceHash: "895d77c23b59d58b"
---

# 檢查點與歷史

**檢查點**是整個儲存庫的已儲存狀態：應用程式、資料庫與檔案一併保存。不論儲存庫多大，`rdc repo commit` 都能瞬間建立一個，因為檢查點與工作副本共用所有未變更的資料。檢查點讓操作人員或替他工作的 AI 代理程式有歷史可讀、能看出變更了什麼，並能安全地回到過去。

## 什麼是檢查點

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

工作副本必須已掛載，可以正在執行中。檢查點記錄訊息、作者、時間與父檢查點，因此檢查點會形成歷史。工作副本照常繼續運作。指令會顯示檢查點的 GUID，並在本機設定檔中記錄檢查點的位置。

檢查點是唯讀的。它無法掛載或啟動，之後也沒有任何東西能改動它，因此它是可靠的回復點。若要執行或編輯某個檢查點，請將它簽出（check out）到新副本（請參閱[回到過去](#go-back)）。

## 當機一致性

執行中應用程式的檢查點具有當機一致性：它保存的是突然斷電時磁碟上會留下的內容。使用日誌或預寫式日誌的資料庫（PostgreSQL、MySQL、SQLite 與多數其他資料庫）會在下次啟動時從該狀態復原，就像斷電之後一樣。仍在應用程式記憶體中的寫入不在檢查點內。若要完全靜止的狀態，請在提交前用 `rdc repo down` 停止應用程式。

## 讀取歷史

```bash
rdc repo log my-app:work
```

`log` 列出工作副本背後的檢查點，最新的在前，包含每個的訊息、作者與時間。它只讀取歷史紀錄，因此不需解鎖任何東西，檢查點再多也維持快速。

## 查看變更

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` 列出兩個相關狀態之間新增、修改、刪除或重新命名的檔案，例如檢查點與工作副本之間，或兩個檢查點之間。它不需讀取儲存庫的資料，因此成本取決於變更量，而不是儲存庫大小。`--content <path>` 顯示單一文字檔的逐行差異。所有選項請參閱 [rdc repo diff](/zh-Hant/docs/repo-diff)。

## 回到過去

回到過去絕不會覆寫任何東西。`checkout` 將檢查點複製到一個**新的**可寫入副本，工作副本與每個檢查點都維持原狀：

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

第一個引數是工作副本上的分支名稱（請參閱[分支名稱](#branch-names)）；不加 `--from` 時，則是檢查點的完整 GUID，也就是 `rdc repo commit` 與 `rdc repo log` 顯示的那一串。寫成 `<guid>@<machine>` 時，同時指定持有該檢查點的機器。啟動新副本、檢查內容，然後保留或刪除它。當它應該取代正式環境時，`rdc repo promote my-app:rollback-test` 會讓它成為正式環境儲存庫。提升（promote）是破壞性操作，因為它會取代正式環境現有的內容；它變更主儲存庫，因此一律要求核准，當設定檔位於[設定檔儲存空間](/zh-Hant/docs/config-storage)時，需要觸碰通行密鑰。

## 合併

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

合併刻意以粗略的單位進行。不加 `--resolve` 時，目標會取得整個來源狀態。使用 `--resolve ours` 或 `--resolve theirs` 時，只在一方變更的檔案取自該方，雙方都變更的檔案則整個取自旗標指定的一方。沒有逐行合併，也沒有衝突標記。請參閱[合併與清理](/zh-Hant/docs/repo-branching-merge)。

## 清理

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

不會自動移除任何東西：沒有保留政策。檢查點只為之後變更的資料占用磁碟空間，但會逐漸累積，因此在執行 `gc` 之前，儲存用量會隨每個檢查點增加。`gc` 只刪除沒有任何分支名稱與 `HEAD` 能到達的檢查點，而且只在加上 `--apply` 時刪除。被提升（promote）取代的內容，也就是標記為 `pre-promote-` 的項目，它不會更動。

## 分支名稱

```bash
rdc repo branch my-app:work --branch before-migration
```

分支名稱指向工作副本的最新檢查點，因此 `checkout` 可以用它代替 GUID。分支名稱、`HEAD` 與過去位置的紀錄存放在本機 CLI 設定檔中，而不在機器上，這和 git 區分物件與 ref 的方式相同。將檢查點推送到另一台機器時，只傳送檢查點，不傳送其分支名稱。

## 供 AI 代理程式使用

[MCP 伺服器](/zh-Hant/docs/ai-agents-mcp)以工具形式提供相同的操作：`repo_commit`、`repo_log`、`repo_diff` 與 `repo_checkout`。代理程式可以在有風險的步驟前建立檢查點、讀取自己的工作改了什麼，並在新副本上從某個檢查點重新開始，而不碰正式環境。除非有人明確同意，否則變更正式環境儲存庫一律遭拒；請參閱 [AI 代理程式安全](/zh-Hant/docs/ai-agents-safety)。

## 檢查點的耗用量

每個檢查點都是一個有自己授權的新儲存庫，每次簽出也是。

- **有帳戶時**（免費帳戶或付費方案），每個檢查點與每次簽出各使用方案每月額度中的一次伺服器建置。每月建置次數列於[方案限制](/zh-Hant/docs/subscription-licensing)。一個檢查點只使用一次建置，之後為其授權續期不會再使用。
- **檢查點不計入儲存庫上限。** 上限只計算原始儲存庫，因此再長的歷史也不會讓方案超出上限。
- **沒有帳戶時**（免費授權），每個檢查點與每次簽出各使用一台機器可同時持有的 3 份免費授權中的一份，每份有效 48 小時。

需要更多檢查點，是改用付費方案的理由之一：較大的建置額度足以支應頻繁的檢查點，例如每次代理程式執行前建立一個。

**相關內容：**[類 Git 分支管理](/zh-Hant/docs/repo-branching)、[rdc repo diff](/zh-Hant/docs/repo-diff)、[分支教學](/zh-Hant/docs/tutorial-branching)、[AI 代理程式安全](/zh-Hant/docs/ai-agents-safety)。
