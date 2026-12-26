---
title: "合併與清理提交"
description: "在不變動使用中儲存庫的情況下，將一個分叉或提交合併到另一個，然後回收無法到達的提交並檢查參照。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: zh-Hant
sourceHash: "825a40ffd0b50bf9"
---

# 合併與清理提交

`rdc repo merge` 將來源提交或分叉併入目標工作分叉。結果先在副本中建立再換入，因此合併即使中斷，原本的目標仍保持完好。`rdc repo gc` 與 `rdc repo admin fsck` 讓提交儲存區保持整潔。提交與分支背後的模型請參閱[類 Git 分支管理](/zh-Hant/docs/repo-branching)。

## 合併

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| 選項 | 說明 |
|---|---|
| `--from <source>` | 來源提交或分叉。必填 |
| `--force` | 先關閉已掛載或執行中的目標，再合併。未加此選項時，這類目標會遭拒絕 |
| `--resolve <ours\|theirs>` | 逐檔的三方合併。兩邊都變更過的檔案保留目標的版本（`ours`）或採用來源的版本（`theirs`） |
| `--base <guid>` | 三方合併的共同祖先。預設為來源提交的父提交，或目標目前的提交 |

不加 `--resolve` 時，合併會採用整個來源映像檔，因此目標的內容會變得與來源相同。加上 `--resolve` 時，只有一邊變更過的檔案取自該邊，兩邊都變更過的檔案依旗標處理。衝突的路徑會被回報：

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

衝突解決以整個檔案為單位。它不會產生行層級的區塊（hunk）或衝突標記。

## 回收無法到達的提交

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

當某個分支末端或 `HEAD` 能沿父提交鏈追溯到一個提交時，該提交即為可到達。`gc` 列出機器上沒有任何參照能到達的提交，只有加上 `--apply` 才會刪除。已掛載的提交或工作分叉絕不會被回收。被提升（promote）取代的資料同樣不會被回收：`gc` 會將這些 `pre-promote-` 項目另外列出，不再需要的項目可用 `rdc repo delete <name>:pre-promote-<date>` 刪除。冒號後面的部分務必寫上：少了它，該名稱指的是應用程式本身。此時，只要設定檔中有該應用程式的分叉，指令就會遭拒絕；否則它會刪除該應用程式。

## 檢查參照

```bash
rdc repo admin fsck -m server-1
```

`fsck` 是唯讀的。它回報懸空參照（指向機器上不存在之提交的分支或 `HEAD`）與孤立提交（沒有任何參照能到達的提交）。若要刪除孤立提交，請先查看 `rdc repo gc -m server-1` 的預覽結果，再加上 `--apply`。

## 相關內容

- [類 Git 分支管理](/zh-Hant/docs/repo-branching)
- [rdc repo diff](/zh-Hant/docs/repo-diff)
