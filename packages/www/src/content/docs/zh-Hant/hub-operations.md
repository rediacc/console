---
title: "Hub 維運"
description: "透過儀表板與稽核紀錄監控 Hub 環境，並清理遭棄置的個人使用者資料。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: zh-Hant
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub 維運

本頁說明已上線的 Hub 的日常維運工作：儀表板、稽核紀錄，以及清理遭棄置的使用者資料。安裝方式請參閱 [Hub](/zh-Hant/docs/hub)。

## 儀表板

每位使用者在 Hub 網域的 `/_hub/dashboard` 有一個儀表板。它顯示執行中的環境及其狀態與範本、前往各路由的一鍵連結、閒置計時器，以及每位使用者的磁碟用量、容器與映像檔數量。統計資料約每 30 秒更新一次。

## 稽核紀錄

在個人使用者常駐程式上，每個由使用者發起的容器或映像檔事件（create、start、stop、destroy、kill、pull、push）都會以一行 JSON 附加到 `/var/log/rediacc/hub/<user>.log`：

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

容器被移除並建立新容器後，紀錄會接續寫入。可用 `logrotate` 限制其大小：

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## 清理遭棄置的資料

長時間運作的主機上會累積個人使用者的資料根目錄。先預覽，再移除常駐程式已不存在且超過門檻時間（預設 30 天）的目錄。其中的映像檔也會一併刪除：

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

若要每天執行，請用主機的排程器（例如 cron）排定第二個指令。`--max-age` 接受小時、天或週，例如 `12h`、`30d` 或 `2w`，但不接受 `0`。

## 停止使用者的環境

[儀表板](#dashboard)上的每個環境都有一個 **Stop** 按鈕。使用者可停止自己的環境。管理員能看到所有環境，並可停止任何一個。停止會結束執行中的行程。工作區與家資料夾會保留，[暫時模式](/zh-Hant/docs/hub-configuration#ephemeral-mode)除外。

若要指定管理員，請在 `hub/.env` 中將 `HUB_ADMIN_USERS` 設為他們的使用者名稱（以逗號分隔），然後在機器上重新啟動 Hub：

```bash
sudo systemctl restart rediacc-hub
```

重新啟動不會停止環境，使用者也會維持登入。

root 也可以在 Hub 所在的機器上操作，無需登入。當 Hub 監聽的連接埠不是 7112 時，請加上 `--port <port>`：

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

在供應商端移除使用者，會在下次登入時生效。`signout` 會立即結束存取並關閉開啟中的終端機，但環境會持續執行，直到執行 `stop` 或閒置逾時為止。停止之前請先將使用者登出，因為已登入使用者的下一個請求會再次啟動環境。

`HUB_ADMIN_USERS`、這三個指令，以及以天或週為單位的 `--max-age`，需要比 4.0.1 更新的 Rediacc 代理程式。`rdc machine setup <machine>` 會更新它。

## 相關內容

- [Hub](/zh-Hant/docs/hub)
- [Hub 設定](/zh-Hant/docs/hub-configuration)
- [Hub OAuth](/zh-Hant/docs/hub-oauth)
- [備份與還原](/zh-Hant/docs/backup-restore)
