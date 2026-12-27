---
title: "遷移 Compose 檔案"
description: "將 docker-compose.yml 調整為適用於 Rediacc 儲存庫：主機網路、服務名稱與自動繫結。"
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: zh-Hant
sourceHash: "c83e1490d45712ec"
---

# 遷移 Compose 檔案

每個儲存庫執行自己的 Docker 常駐程式，其中每個服務各有自己的位址。為一般 Docker 撰寫的 compose 檔案，只要刪除幾處內容就能在 `renet compose`（Rediacc 代理程式用來啟動服務的指令）下執行。不需要新增任何東西。

`rdc repo import-check` 依儲存庫套用的規則檢查 compose 檔案，列出需要的變更。請參閱[先檢查應用程式](/zh-Hant/docs/migration#check-the-app-first)。

## 調整前後

傳統檔案：

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

儲存庫檔案：

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## 需要變更的內容

1. **移除 `ports:` 對應。** 主機網路會忽略它們。若要透過 HTTP 對外提供服務，請加上 `rediacc.service_port` 標籤。TCP 與 UDP 轉送使用 `rediacc.tcp_ports` 與 `rediacc.udp_ports`。
2. **移除 `network_mode`。** `renet compose` 會為每個服務設定主機網路。
3. **保留重新啟動政策。** 它們會自動處理，停止的容器由看門狗（watchdog）重新啟動。
4. **用服務名稱連線。** 每個服務名稱在儲存庫內會解析到正確位址，例如 `postgres` 或 `redis`。連線字串中的原始 IP（尤其是存在資料庫或設定檔中的）會破壞分叉隔離。名稱在每個分叉中都能正確解析。
5. **不必調整繫結。** 服務可以監聽 `0.0.0.0` 或 `localhost`，最後仍使用自己的位址。儲存庫之間不會發生連接埠衝突。

服務的位址也可透過 `{SERVICE}_IP` 取得：服務名稱轉大寫，連字號換成底線。服務 `listmonk-app` 會變成 `LISTMONK_APP_IP`。不一定要明確繫結到它。

## 遭封鎖的設定

`privileged: true`、`pid: host`、`ipc: host` 以及掛載到系統路徑的主機 bind mount 會被拒絕。請勿設定由 `renet compose` 注入的標籤，例如 `rediacc.service_ip`。需要手動設定的標籤列於[路由標籤](/zh-Hant/docs/networking-labels)。

## 檢查結果

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

如果某個服務行為異常，請確認它是透過 `renet compose` 而非 `docker compose` 啟動的。

## 相關內容

- [遷移指南](/zh-Hant/docs/migration)
- [服務網路](/zh-Hant/docs/services-networking)：位址分配
- [網路](/zh-Hant/docs/networking)：路由與網域
- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
