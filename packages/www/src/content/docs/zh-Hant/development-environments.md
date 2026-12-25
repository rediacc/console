---
title: 數秒內建立開發環境
description: 在數秒內將正式環境儲存庫分叉成隔離、用完即丟的開發環境，擁有相同的資料與服務。
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: zh-Hant
sourceHash: "18f994c9e44e7db7"
---

# 數秒內建立開發環境

預備環境會因手動變更、版本不一致與資料過時而逐漸偏離正式環境。[分叉](/zh-Hant/docs/repositories)可以避免這個問題：它是儲存庫的副本，與來源共用未變更的資料，因此環境能在數秒內以真實資料與真實服務定義啟動，而且在出現差異之前幾乎不占用額外磁碟空間。

> 本頁描述的是使用情境，不是客戶案例。

## 分叉帶給開發人員什麼

- **與正式環境一致。** 分叉擁有父儲存庫在分叉當下的檔案、資料庫與 compose 定義。
- **速度。** 分叉 1 GB 與 100 GB 儲存庫所需時間大致相同。`--up` 在同一步驟中掛載並啟動服務。
- **隔離。** 分叉有自己的 Docker 常駐程式與私有位址。在其中的工作無法影響父儲存庫。
- **低成本。** 共用區塊只儲存一次，因此只有變更部分占用空間。
- **認證資訊安全。** [儲存庫機密](/zh-Hant/docs/repositories-secrets)不會複製到分叉，因此開發副本無法以正式環境的身分對外部服務操作。

寫入儲存庫內檔案的認證資訊會隨資料一起複製。請參閱 [Rediacc 不隔離哪些內容](/zh-Hant/docs/ai-agents-safety#what-rediacc-does-not-isolate)。

## 建立與丟棄環境

1. 分叉儲存庫並啟動：

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. 查看輸出中代理伺服器的路由，或執行 `rdc machine status server-1 --containers`。分叉路由位於父儲存庫的子網域下，例如 `api-fork-feature-x.my-app.server-1.example.com`。
3. 在分叉中工作。`rdc repo diff my-app:feature-x` 顯示哪些檔案已變更。
4. 完成後移除：

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

`rdc` 是命令列工具，因此相同的指令也可以從指令稿或 CI 工作執行。如果下一步不需要服務就緒，請在 `--up` 後加上 `--no-wait`。

## 保留有價值的狀態

證明有用的分叉可以凍結成具名的提交，之後再簽出。請參閱[類 Git 分支管理](/zh-Hant/docs/repo-branching)。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [類 Git 分支管理](/zh-Hant/docs/repo-branching)
- [rdc repo diff](/zh-Hant/docs/repo-diff)
- [時光回溯復原](/zh-Hant/docs/time-travel-recovery)
- [零風險升級](/zh-Hant/docs/risk-free-upgrades)
