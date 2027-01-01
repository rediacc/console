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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

應用程式會連同它的分叉一起搬移。系統會先在它們執行期間將它們全部複製過去。接著它們逐一停止、搬移並啟動，應用程式排在最先。若磁碟已加密，而設定檔中沒有它的密碼，系統會在複製任何內容之前要求輸入密碼。

兩台機器都需要支援這種搬移方式的 Rediacc 版本。若其中一台的版本較舊，則不會複製任何內容，指令會指出需要更新的機器：`rdc machine setup <machine>`。

## 舊磁碟

舊機器會保留每個應用程式的磁碟，自它在新機器上啟動起至少 7 天。如果舊機器在此期間曾關機，則需要更久，因為只計算舊機器運作的時數。不會有任何東西從這個磁碟啟動。`rdc repo deleted list` 會列出它以及它最早何時會被移除。使用 `--keep-source` 時，它會一直保留，直到有人在終端機上將它刪除：`rdc repo delete my-app@server-1 --now`。

若要將應用程式連同之後寫入的所有內容搬回去，請反方向使用相同的指令。這可以立即進行。只要舊磁碟還在，就只需傳送差異部分：

```bash
rdc repo migrate my-app --to server-1
```

這個過程只會讀取舊磁碟。它的移除時間維持不變，因此舊機器上之後會有該應用程式的兩個磁碟：使用中的那個，以及較舊的那個。`rdc repo deleted list` 會列出這兩個。在終端機前的人可以用 `rdc repo delete my-app@server-1 --old-disk` 刪除較舊的那個。在此之前，該應用程式無法刪除，也無法再次搬走。

若要直接採用舊磁碟原本的內容，捨棄之後寫入的資料，請先刪除新機器上的應用程式，以免兩份應用程式同時寫入新資料，然後再取回舊磁碟：

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

有分叉的應用程式，在刪除指令中要連同標籤一起指定，此處為 `my-app:latest@server-2`。

## 搬移中斷時

指令會說明應用程式與每個分叉位於何處：在舊機器上、在新機器上，或停在中途但資料完整。每一項旁邊都列出接續執行的指令。多數情況下就是再次執行同一個 `rdc repo migrate`，它會向兩台機器查詢，並從搬移停下的地方繼續。`rdc repo status my-app` 也會指出尚未結束的搬移，並提供兩條路：完成搬移的指令，以及放棄搬移的指令。

若要在應用程式仍在舊機器上時放棄搬移，請指定相同的目標並加上 `--abandon`：

```bash
rdc repo migrate my-app --to server-2 --abandon
```

應用程式會留在原處，目標上等待中的副本會被刪除。指令也會說明應用程式及其分叉中哪些正在執行。搬移中斷時，原本就已停止的應用程式或分叉仍維持停止。剛中斷時，機器可能仍在重新啟動應用程式：這時指令會要求您幾分鐘後再執行一次。若搬移已進行到更後面的階段，放棄要求會遭到拒絕，並提供完成搬移的指令。對於這段期間已在舊機器上遭刪除的應用程式，`--abandon` 同樣有效。只有真人能放棄這樣的搬移，而且僅限舊機器能證明自己仍保有完整磁碟的期間。

![Repository Live Migration](/img/repo-migrate-flow.svg)

## 選項

| 選項 | 說明 |
|---|---|
| `--to <place>` | 目的地機器或叢集 |
| `--provision <provider>` | 先透過雲端供應商佈建目標，例如 `hetzner` 或 `linode` |
| `--checkpoint` | 此版本不接受。應用程式會從自己的磁碟啟動 |
| `--bwlimit <limit>` | 傳輸速率上限，例如 `12.5M`、`12Mi` 或 `100Mbps` |
| `--skip-dns` | 不變更 DNS 紀錄 |
| `--keep-source` | 保留舊磁碟，直到有人將它刪除。未指定此選項時，它會在至少 7 天後移除 |
| `--abandon` | 在應用程式仍在舊機器上時，放棄已中斷的搬移 |
| `--delta-base <guid>`, `--strategy <strategy>` | 切換時差異傳輸的進階控制。請參閱[差異傳輸](/zh-Hant/docs/repo-branching-delta) |

## 推送或遷移

| | `repo push` | `repo migrate` |
|---|---|---|
| 操作 | 複製 | 搬移 |
| 事後的來源端 | 不變 | 已停止，其磁碟保留至少 7 天；指定 `--keep-source` 時則保留到有人將它刪除為止 |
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
