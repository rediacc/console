---
title: "類 Git 分支管理"
description: "把分叉當作 git 提交：將分叉凍結成不可變的提交、為分支命名、把提交簽出為可寫入的分叉，並瀏覽歷史。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: zh-Hant
sourceHash: "bc3cbc366cf18cbc"
---

# 類 Git 分支管理

Rediacc 將即時分叉變成類似 git 的歷史。**提交（commit）** 是凍結的分叉，內容逐位元組固定，且無法掛載。**分支（branch）** 是指向某個提交的名稱。`rdc repo checkout` 將提交轉回可寫入的分叉，`rdc repo merge` 合併兩條歷史線。

機器保存提交。本機 CLI 設定檔保存分支名稱、`HEAD` 與 reflog，這與 git 將物件和參照分開的方式相同。

## 何時使用

- 凍結值得保留的分叉並為它命名，例如 AI 代理程式在正式環境分叉中執行的結果。
- 在高風險遷移之前提交，取得一個無法被變更的回復點。
- 用 [`rdc repo diff`](/zh-Hant/docs/repo-diff) 比較任兩個提交。
- 用 [`rdc repo merge`](/zh-Hant/docs/repo-branching-merge) 將審查過的工作線合併回去。

一次性的副本用一般的 `rdc repo fork` 就夠了。當某個狀態值得命名或發布時，提交才有價值。

## 提交

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

分叉必須已掛載。提交會記錄訊息、作者、時間與父提交，工作分叉則照常繼續。提交不可變的儲存庫會遭拒絕：請先將它簽出為可寫入的分叉。

## 分支

```bash
rdc repo branch my-app:work --branch staging
```

這只會在本機設定檔中記錄一個名稱。分叉至少需要一個提交。

## 簽出

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

第一種形式依提交的完整 GUID 簽出，該 GUID 由 `rdc repo commit` 輸出。使用縮短的 GUID 會找不到提交。使用 `--from` 時，第一個引數是該工作分叉上的分支名稱。不論儲存庫大小，簽出幾乎即時完成。

## 瀏覽歷史

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` 讀取提交時記錄的父鏈，不需掛載任何東西，最新的排在最前面。JSON 結果包含 `success`、`start` 與 `entries` 陣列。每個項目有 `guid`、`parent`、`immutable`，以及（若有設定）`message`、`author` 與 `committed_at`。

## 不可變的分叉

`rdc repo fork --immutable` 一步建立凍結的分叉，不需另外提交。當作兩台機器上必須完全相同的基準、用於[差異傳輸](/zh-Hant/docs/repo-branching-delta)時很有用。

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## 限制

- 分支名稱、`HEAD` 與 reflog 存放在本機設定檔中，而非機器上。推送提交只會傳送提交，不會傳送分支名稱。
- 提交無法掛載。要執行或編輯請先簽出。
- 歷史是單一父鏈。`log` 會停在所查詢機器上缺少中繼資料的提交。

## 相關內容

- [合併與清理提交](/zh-Hant/docs/repo-branching-merge)
- [差異推送與拉取](/zh-Hant/docs/repo-branching-delta)
- [rdc repo diff](/zh-Hant/docs/repo-diff)
- [儲存庫](/zh-Hant/docs/repositories)
- [分支教學](/zh-Hant/docs/tutorial-branching)
