---
title: "自動啟動與復原"
description: "自動啟動如何在開機時啟動儲存庫、定期協調程式如何復原之後停擺的儲存庫，以及如何檢查復原狀態。"
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: zh-Hant
sourceHash: "03b14ffb143cdc05"
---

# 自動啟動與復原

啟用自動啟動的儲存庫會在開機時自行啟動。如果之後停擺，定期協調程式會把它恢復運作，不會出現提示，也不需手動重新啟動。啟用與停用自動啟動的方法，請參閱[開機自動啟動](/zh-Hant/docs/services-autostart)。

## 自動啟動的運作方式

啟用自動啟動時，會在儲存庫的加密磁碟區上加入一個隨機金鑰檔作為第二種解鎖方式，讓機器不需磁碟金鑰即可掛載。磁碟金鑰照常有效。開機時，`rediacc-autostart.service` 單元會掛載每個自動啟動的儲存庫、啟動其 Docker 常駐程式，並執行 Rediaccfile 的 `up()` 掛鉤。關機時會執行 `down()`、停止 Docker 並關閉磁碟區。

> **安全注意事項：** 金鑰檔不需磁碟金鑰即可開啟儲存庫。任何擁有該機器 root 權限的人都能掛載自動啟動的儲存庫。在敏感儲存庫上啟用自動啟動前，請先依威脅模型衡量此風險。

在快速金鑰檔解鎖功能出現之前建立的儲存庫，每次掛載都要花費數秒進行金鑰衍生。轉換這些儲存庫是操作人員在機器上、於儲存庫未掛載時執行的工作。

## 定期協調程式

開機自動啟動每次開機只執行一次，而路由器看門狗只會重新啟動「已掛載且 Docker 常駐程式執行中」的儲存庫內的容器。其餘情況由協調程式處理。`rediacc-autostart-reconcile.timer` 單元約每 3 分鐘觸發一次，檢查每個自動啟動的儲存庫：

1. 磁碟區是否已掛載？
2. 其 Docker 常駐程式是否在執行？
3. 其服務是否已啟動？

任一檢查失敗時，協調程式會使用金鑰檔掛載磁碟區、啟動常駐程式並執行 `up()`。健康的儲存庫、正在進行[冷備份](/zh-Hant/docs/backup-restore-cold)的儲存庫，以及處於退避期間的儲存庫會略過。

| 層級 | 處理對象 |
|-------|---------|
| 路由器看門狗 | 健康儲存庫內當掉的容器 |
| 協調程式 | 磁碟區或 Docker 常駐程式消失的儲存庫 |

## 退避與失敗標記

復原失敗的儲存庫會以逐漸拉長的間隔重試。

| 失敗次數 | 下次嘗試前的等待時間 |
|---------------|------------------------------|
| 1 | 1 分鐘 |
| 2 | 2 分鐘 |
| 3 | 5 分鐘 |
| 4 | 15 分鐘 |
| 5 | 30 分鐘 |
| 6 次以上 | 60 分鐘 |

連續失敗 5 次後，協調程式會寫入標記檔並記錄錯誤。標記不受紀錄檔輪替影響，代表該儲存庫需要操作人員處理。自動復原會繼續，每 60 分鐘嘗試一次。復原成功後，標記會移除。

常見原因：

- 儲存庫授權不受信任或已過期。
- 金鑰檔遭刪除，沒有磁碟金鑰就無法掛載。
- Rediaccfile 損壞，例如語法錯誤，或 `up()` 一律失敗。

## 檢查復原狀態

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

每個標記檔以儲存庫 GUID 命名。可用 `rdc repo list` 對照出名稱。排除原因後，60 分鐘內會再次嘗試。若要在下次計時器觸發時就重試，請刪除標記與已儲存的等待狀態：

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## 相關內容

- [開機自動啟動](/zh-Hant/docs/services-autostart)
- [備份與還原](/zh-Hant/docs/backup-restore)
