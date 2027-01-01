---
title: "疑難排解"
description: "常見 SSH、建置、儲存庫、服務、Docker 與終端機問題的解決方法，以及如何聯絡支援。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: zh-Hant
sourceHash: "872f870150eec9b2"
---

# 疑難排解

大多數問題都出在以下幾個地方：SSH 連線、機器建置、儲存庫的服務，或其 Docker 常駐程式。先從 `rdc doctor` 開始，它會檢查 CLI、Rediacc 代理程式、Docker 和使用中的設定檔，並以結束代碼 `0`、`1`（有警告）或 `2`（有錯誤）結束。

## SSH 連線失敗

1. 用 `rdc term connect server-1 -c "hostname"` 測試連線。一個步驟即可驗證 DNS、SSH 連接埠和金鑰驗證。
2. 用 `rdc machine list` 確認位址、使用者和連接埠。
3. 用 `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` 手動連線，以區分是 CLI 問題還是網路問題。
4. 用 `rdc machine scan-keys server-1` 更新主機金鑰。

## 主機金鑰不符

重新安裝過的伺服器或變更過的 SSH 金鑰會導致 "host key verification failed" 錯誤。取得新金鑰，這會同時更新設定檔：

```bash
rdc machine scan-keys server-1
```

## 機器建置失敗

- SSH 使用者需要免密碼的 `sudo`。
- 伺服器需要足夠的可用磁碟空間。
- 加上 `--debug` 重新執行以取得詳細輸出：`rdc machine setup server-1 --debug`。

因發行版而異的原因（SELinux、AppArmor、套件管理工具、缺少核心模組）請參閱[疑難排解：發行版](/zh-Hant/docs/troubleshooting-distributions)。

## 建立儲存庫失敗

- 確認機器建置已完成，這樣資料儲存區才會存在。
- 檢查可用磁碟空間。
- 如果缺少 Rediacc 代理程式，重新執行建置以重新安裝。

## 服務啟動失敗

1. 確認 Rediaccfile 是有效的 Bash。
2. 確認它呼叫的是 `renet compose --`，而不是 `docker compose`（[服務](/zh-Hant/docs/services)）。
3. 確認映像檔可以拉取，例如在 `up()` 中使用 `renet compose -- pull`。
4. 查看容器紀錄：

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## 權限不足

- 儲存庫操作在伺服器上透過 `sudo` 執行，因此 SSH 使用者必須有權使用它。
- 檢查資料儲存區目錄的權限。

## Docker 問題

容器在主機的 Docker 上執行，而不是在儲存庫的 Docker 上、`docker run` 中沒有網路，以及 Rediacc 代理程式升級後常駐程式無法啟動，這些問題請參閱[疑難排解：Docker](/zh-Hant/docs/troubleshooting-docker)。

## VS Code 權限錯誤

執行 `rdc vscode connect` 時出現 `scp: ... Permission denied` 之類的錯誤，是由舊版 Rediacc 代理程式的工作階段留下的檔案造成。目前版本會在連線時修復擁有權。如果錯誤仍然存在，請[重新啟動儲存庫的常駐程式](/zh-Hant/docs/troubleshooting-docker)，再重新連線。

## 終端機無法開啟

- 用 `rdc term connect server-1 -c "ls -la"` 直接執行指令。
- 加上 `--external` 強制開啟獨立的終端機視窗。
- 在 Linux 上，請安裝 `gnome-terminal`、`xterm` 或其他終端機模擬器。

## 聯絡支援

如果上述方法無效，入口網站的「支援」頁面（`/account/support`）可傳送訊息給 Rediacc 團隊。預計 48 小時內回覆。

1. 執行 `rdc doctor` 並保留其輸出。
2. 選擇主旨：一般詢問、技術支援、合作洽詢、災難復原或其他。
3. 說明問題，附上指令、錯誤訊息和相關機器。
4. 選取**傳送訊息**。

## 相關內容

- [監控](/zh-Hant/docs/monitoring)
- [疑難排解：Docker](/zh-Hant/docs/troubleshooting-docker)
- [服務](/zh-Hant/docs/services)
- [系統需求](/zh-Hant/docs/requirements)
