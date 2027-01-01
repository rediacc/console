---
title: "Rediaccfile 生命週期"
description: "Rediaccfile 函式的健康檢查、修復類別、逾時與關閉順序。"
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: zh-Hant
sourceHash: "34c86df1d8a0ed66"
---

# Rediaccfile 生命週期

除了 `up()` 與 `down()`，Rediaccfile 還可以回報儲存庫的健康狀態並加以修復。每個函式都有時間限制，且在容器停止前，`down()` 一定有機會執行完成。基礎概念請參閱[服務](/zh-Hant/docs/services)。

## 健康狀態

`health()` 透過結束代碼回報儲存庫本身的狀態：`0` 正常、`1` 警告、`2` 錯誤、`75` 仍在暖機（屬於警告）。它在 `rdc repo health`、`rdc machine health` 以及部署健康閘門中執行。

- 每個 Rediaccfile 的 `health()` 都會執行，以最嚴重的等級為準。
- 沒有任何 Rediaccfile 定義 `health()` 的儲存庫會回報沒有檢查，絕不視為健康。
- 對 `rdc repo health` 與 `rdc machine health` 而言，逾時屬於錯誤。部署健康閘門則視為仍在暖機，並重試。

## 修復

`repair()` 在 `rdc repo repair` 時執行，以及在 `rdc machine repair` 時針對 `health()` 不正常的儲存庫執行。只有當同一檔案的 `health()` 不正常時它才會執行，之後 `health()` 會再執行一次。`repair()` 失敗或逾時屬於錯誤。仍在暖機的儲存庫應讓它繼續，不要干預。

`repair()` 會收到 `REDIACC_HEALTH_LEVEL`（`warning` 或 `error`）與 `REDIACC_HEALTH_OUTPUT`（`health()` 輸出的結尾部分）。以註解行宣告該函式的安全程度：

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| 類別 | 由誰執行 |
|---|---|
| `auto-safe` | `rdc machine repair` 與 `rdc repo repair` 自行執行 |
| `auto-with-backup` | 只有加上 `--with-backup`，且快照成功後才執行 |
| `operator-only` | 絕不自行執行。`rdc repo repair` 會先詢問，或以 `--yes` 略過詢問；`rdc machine repair` 絕不執行它 |

沒有宣告的 `repair()` 視為 `operator-only`。`window=only` 將執行限制在機器的維護時段內（請參閱[監控](/zh-Hant/docs/monitoring#repair)），除非指定 `--window-override`。若有多行宣告類別，以限制最嚴格的為準。

## 逾時

`up()` 與 `down()` 各有 10 分鐘。Rediaccfile 可以用註解行提高限制：

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| 鍵 | 預設值 | 上限 |
|---|---|---|
| `up` | 10 分鐘 | 60 分鐘 |
| `down` | 10 分鐘 | 15 分鐘 |
| `backup` | 30 秒 | 300 秒 |
| `health` | 30 秒 | 300 秒 |
| `repair` | 5 分鐘 | 30 分鐘 |

指示詞只能提高限制，且不會超過上限，因此儲存庫無法把 `down()` 的時間縮短到使它被強制終止。未知的鍵會被忽略並發出警告。逾時時，系統先要求函式停止，10 秒後強制終止。

## 關閉順序

在 `down()` 完成之前，儲存庫的容器不會停止。這涵蓋 `rdc repo down --unmount`、`machine converge`、儲存庫 Docker 服務重新啟動以及主機關機，每次停止時 `down()` 執行一次。

- 在必須先執行 `down()` 的流程中（例如 `repo down --unmount`），若 `down()` 逾時，容器會保持執行。加上 `--force` 則照樣繼續。
- 在主機關機或服務重新啟動期間，若 `down()` 逾時，它會被強制終止，停止程序繼續進行。
- Docker 常駐程式或主機當機，或斷電時，會略過 `down()`。

## 相關內容

- [服務](/zh-Hant/docs/services)
- [自動啟動與復原](/zh-Hant/docs/autostart-recovery)
- [監控](/zh-Hant/docs/monitoring)
