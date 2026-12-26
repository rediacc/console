---
title: "rdc repo diff"
description: "顯示兩個分叉儲存庫之間 git 風格的檔案層級差異，不需掛載或手動走訪兩邊的目錄樹。"
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: zh-Hant
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` 列出兩個相關儲存庫之間有變更的檔案：分叉與其父儲存庫，或任兩個從共同祖先分叉出來的儲存庫。此指令是唯讀的。它在機器上執行，成本取決於變更的資料量而非儲存庫大小，因此做了相同編輯的 1 GB 與 100 GB 儲存庫耗時相同。

## 使用時機

- 在將變更合併回去之前，查看 AI 代理程式在正式環境的分叉中動了哪些檔案。
- 還原之後，確認預期的檔案都已還原，且沒有其他內容偏離。
- 檢視長期存在之分叉所累積的差異。

兩邊必須有共同的分叉祖先，因此不相關的儲存庫無法比較。

## 執行比較

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

位置參數的 ref 是目標（新的一方）。`--base` 是舊的一方，預設為本機設定檔中記錄的父儲存庫。

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` 代表新增，`M` 代表修改，`D` 代表刪除，`R` 代表重新命名。

## 選項

| 選項 | 說明 |
|---|---|
| `--base <ref>` | 要比較的儲存庫 |
| `--name-only` | 每行一個路徑，不含狀態字母 |
| `--stat` | 每個檔案的位元組與區塊變更量，附總計 |
| `--content [path]` | 單一文字檔的 unified diff。二進位檔會回報 `Binary files differ` |
| `--fast` | 略過內容確認。速度較快，但可能把未修改的檔案也列為已修改 |
| `-o json` | 供指令稿與代理程式使用的結構化輸出 |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON 輸出

結果位於標準封套的 `data` 中（[JSON 輸出參考](/zh-Hant/docs/ai-agents-json-output)）：計數 `added`、`modified`、`deleted` 與 `renamed`、`total_bytes_changed`，以及一個 `entries` 陣列。進度訊息送到 stderr，因此 stdout 保持乾淨，可供 `jq` 使用。

| 項目欄位 | 說明 |
|---|---|
| `status` | `A`、`M`、`D` 或 `R` |
| `path`, `old_path` | 目標端的路徑。`old_path` 於重新命名時出現 |
| `type` | `file`、`dir`、`symlink` 或 `other` |
| `old_size`, `size` | 兩端各自的位元組大小 |
| `bytes_changed`, `blocks_changed` | 變更的資料量，向上取整到完整區塊 |
| `content_changed` | 是否為內容變更，而不只是中繼資料 |
| `mode_changed`, `uid_changed`, `gid_changed` | 中繼資料變更，為 true 時一併附上舊值與新值 |
| `old_target`, `new_target` | 有變更之符號連結的指向目標 |

## 限制

- 只有當同一個檔案保有其識別時，才會偵測到重新命名。刪除後再重新建立，會顯示為一項刪除加一項新增。
- `--content` 只處理文字檔。
- 即使只有少量位元組變更，碎片化嚴重的檔案系統仍會拉長執行時間。

## 相關內容

- [類 Git 分支管理](/zh-Hant/docs/repo-branching)
- [儲存庫](/zh-Hant/docs/repositories)
- [加密磁碟映像檔的 Git diff](/zh-Hant/blog/git-diff-for-encrypted-disk-images)
