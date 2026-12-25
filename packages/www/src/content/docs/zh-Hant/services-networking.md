---
title: "服務網路"
description: "服務如何取得自己的 IP 位址、容器如何以名稱互相連線，以及重新啟動政策的行為。"
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: zh-Hant
sourceHash: "3cc17f5ccb1ce400"
---

# 服務網路

每個儲存庫都有自己的私有位址範圍，每個服務在其中有自己的位址。不同儲存庫中的服務可以使用相同的連接埠而不衝突，且彼此無法連線。服務如何透過反向代理伺服器對外公開，請參閱[網路](/zh-Hant/docs/networking)。

## 服務對應表

儲存庫根目錄的 `.rediacc.json` 將每個服務名稱對應到一個 **槽位（slot）**，每個槽位是儲存庫範圍中的一個位址：

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

此檔案不需要手動撰寫。`rdc repo up` 會在每個有 Rediaccfile 的目錄中尋找 compose 檔案（`docker-compose.yml`、`docker-compose.yaml`、`compose.yml` 或 `compose.yaml`），將新服務加到下一個空槽位並儲存結果。

一個儲存庫最多可容納 61 個服務（槽位 0 到 60）。槽位在儲存庫的整個生命週期中保持相同位址，因此部署後請勿變更槽位指派。

每個位址以 `{SERVICE}_IP` 匯出給 Rediaccfile，名稱轉為大寫、連字號改為底線：`listmonk-app` 會變成 `LISTMONK_APP_IP`。

## 在 compose 中使用服務

`renet compose` 是 Rediaccfile 用來啟動服務的指令，它為每個服務設定主機網路。請勿手動加入 `network_mode: host`。服務可以繫結 `0.0.0.0` 或 `localhost`，最後仍會落在自己的位址上。要連到另一個服務，請使用它的**服務名稱**，名稱會解析到正確的位址，分叉也一樣。

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

不要把 `${POSTGRES_IP}` 放進儲存在資料庫或設定檔中的連線字串。這會把原始 IP 寫死，破壞分叉隔離，並且無法通過驗證。

分叉的路由位於父儲存庫的子網域之下：`{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`。分叉不使用自訂網域。

## 重新啟動政策

`restart: always`、`unless-stopped` 與 `on-failure` 可以放心保留在 compose 中。Rediacc 在執行中的容器上將它們換成 `restart: no`，以免 Docker 本身的重新啟動機制在檢查點與還原期間，從過時的狀態恢復容器。原始值儲存在 `.rediacc.json` 的 `services.<name>.restart_policy` 之下，由機器層級的看門狗程式依此重新啟動停止的容器。

- 容器停止後，看門狗程式會等待 30 秒，以免和剛執行 `docker stop` 的維運人員相衝突。
- `on-failure` 只在非零結束後重新啟動。正常停止（結束代碼 0）不算失敗，會保持停止。
- 為冷備份而刻意停止的容器，之後會重新啟動，不論其政策為何。
- `docker inspect` 一律顯示 `no`。`.rediacc.json` 中儲存的政策才是真正的意圖。
- 儲存的政策若已過時，再次執行 `rdc repo up` 即可修正，它會重新建立容器。

## 橋接網路已關閉

儲存庫的 Docker 常駐程式沒有橋接網路。在儲存庫的 shell 中直接執行 `docker run <image>` 可以啟動，但容器沒有 DNS，也無法對外連線，因為橋接網路會繞過儲存庫之間的隔離。服務請使用 `renet compose`。臨時除錯時，請加上 `--network host`：

```bash
docker run --rm --network host -it ubuntu bash
```

## 相關內容

- [服務](/zh-Hant/docs/services)
- [網路](/zh-Hant/docs/networking)
- [備份與還原](/zh-Hant/docs/backup-restore)
