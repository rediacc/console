---
title: "遷移儲存庫"
description: "以短暫的停機將儲存庫移到另一台機器，並清理操作失敗後留下的殘留物。"
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: zh-Hant
sourceHash: "43077971f9f377e3"
---

# 遷移儲存庫

`rdc repo migrate` 將儲存庫從一台機器搬到另一台。第一次複製在應用程式執行期間進行。接著應用程式停止，傳送這段期間的變更，然後它在新機器上啟動。停機時間包含應用程式關閉、這最後一次複製，以及在新機器上啟動，通常為數秒到數分鐘。

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## 遷移的過程

1. **預先複製。** 儲存庫在來源端持續執行的同時傳輸資料。
2. **切換。** 儲存庫在來源端停止，系統同步剩餘的變更，然後在目標端啟動。
3. **轉向。** 路由指向新機器，並更新 DNS（指定 `--skip-dns` 時不更新）。

預設情況下，搬移成功後會刪除來源端的映像檔。傳入 `--keep-source` 可保留它們。

![Repository Live Migration](/img/repo-migrate-flow.svg)

## 選項

| 選項 | 說明 |
|---|---|
| `--to <place>` | 目的地機器或叢集 |
| `--provision <provider>` | 先透過雲端供應商佈建目標，例如 `hetzner` 或 `linode` |
| `--checkpoint` | 目前不接受。應用程式在目標機器上從自己的磁碟全新啟動 |
| `--bwlimit <limit>` | 傳輸速率上限，例如 `12.5M`、`12Mi` 或 `100Mbps` |
| `--skip-dns` | 不變更 DNS 紀錄 |
| `--keep-source` | 搬移成功後保留來源映像檔 |
| `--delta-base <guid>`, `--strategy <strategy>` | 切換時差異傳輸的進階控制。請參閱[差異傳輸](/zh-Hant/docs/repo-branching-delta) |

## 推送或遷移

| | `repo push` | `repo migrate` |
|---|---|---|
| 操作 | 複製 | 搬移 |
| 事後的來源端 | 不變 | 移除，除非指定 `--keep-source` |
| 停機時間 | 無 | 短暫切換 |
| DNS 更新 | 否 | 是，除非指定 `--skip-dns` |
| 典型用途 | 備份、預備環境副本 | 更換機器 |

## 清理殘留物

刪除儲存庫或從失敗的操作中復原後，可能殘留孤立的掛載目錄和鎖定檔。先預覽，再移除：

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

只會移除沒有對應儲存庫映像檔的資源，非空的掛載目錄永遠不會移除。完整選項請參閱[清理（Pruning）](/zh-Hant/docs/pruning)。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [即時遷移教學](/zh-Hant/docs/tutorial-live-migration)
- [遷移指南](/zh-Hant/docs/migration)
