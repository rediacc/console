---
title: "疑難排解：Docker"
description: "修復容器位於錯誤的 Docker 常駐程式、容器沒有網路，以及 Rediacc 代理程式升級後儲存庫常駐程式失敗的問題。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: zh-Hant
sourceHash: "baaa161ad9ff5978"
---

# 疑難排解：Docker

每個儲存庫執行自己的 Docker 常駐程式，與主機及其他儲存庫隔離。多數 Docker 的意外狀況，來自連到錯誤的常駐程式或這項隔離。

## Docker 指令使用了錯誤的常駐程式

每個儲存庫有自己的 Docker 常駐程式。請透過儲存庫 shell 執行 Docker 指令，它會選取正確的常駐程式：

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

出現在主機本身 Docker 上的容器，通常來自 Rediaccfile 中的 `sudo docker`。`sudo` 會丟棄用來選取儲存庫常駐程式的環境，Rediacc 會封鎖該呼叫。請移除 `sudo`：Rediaccfile 函式本來就以所需權限執行。

## `docker run` 內沒有網路

在儲存庫 shell 中以一般 `docker run` 啟動的容器沒有可路由的網路，因此 `apt update`、`pip install` 與 `curl` 會在 DNS 階段失敗。這是刻意的設計：儲存庫彼此隔離，以 `renet compose` 啟動的服務取得自己的位址。一次性容器請加上 `--network host`：

```bash
docker run --rm --network host -it ubuntu bash
```

正式環境服務請使用 Rediaccfile（[服務](/zh-Hant/docs/services)）。

## Rediacc 代理程式升級後常駐程式失敗

儲存庫的 Docker 設定在每次啟動時重新產生，因此不需要遷移。請重新啟動儲存庫常駐程式，讓它們改用已安裝的版本，一次處理一個儲存庫。這會重新啟動每個儲存庫的容器：

```bash
rdc machine restart-services server-1 --include-docker
```

如果某個儲存庫仍然失敗，請停止再啟動它，然後查看機器的檢查發現：

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## 相關內容

- [疑難排解](/zh-Hant/docs/troubleshooting)
- [服務](/zh-Hant/docs/services)
