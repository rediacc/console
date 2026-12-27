---
title: "Hub"
description: "為每位使用者提供經過驗證、彼此隔離的容器環境，各有自己的 Docker 常駐程式，依需求啟動，閒置時移除，工作區則保留。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: zh-Hant
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub 透過 OAuth2 登入提供以使用者為單位的容器化環境。使用者開啟一個網址，以任何 OAuth2 提供者驗證身分後，即進入個人容器。容器依需求啟動，每位使用者有隔離的 Docker 常駐程式，閒置的容器會被移除，其工作區則保留。

Hub 完全透過儲存庫 `docker-compose.yml` 中某一服務的標籤設定。它以主機上的服務形式執行，使用 `sudo renet hub install`（機器上 Rediacc 代理程式的指令）安裝在機器上。

## 運作方式

1. 使用者開啟 `code.example.com` 或任何其他已設定的前綴。
2. 沒有工作階段 Cookie 時，Hub 會重新導向至 OAuth2 提供者。
3. 登入後，Hub 尋找使用者的容器。若不存在，就建立專屬的 Docker 常駐程式並啟動容器。
4. 請求會由 Hub 轉送到該容器。
5. 閒置逾時後，容器會被移除，使用者的常駐程式停止以釋放記憶體。工作區與家資料夾保留。下次造訪時會建立新的容器。工作區與家資料夾中的檔案仍在。執行中的程式、終端機工作階段，以及安裝在容器其他位置的任何內容則已不在。

## 建置 Hub

1. 將 Hub 服務加入儲存庫的 `docker-compose.yml`。標籤 `rediacc.install_as=systemd` 讓它以主機服務執行，個人使用者常駐程式需要如此：

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   每個路由都需要自己的 Traefik router，指向 Hub 的連接埠 7112。

2. 將 OAuth2 設定與 `HUB_DOMAIN` 放入 `hub/.env`（請參閱 [Hub OAuth](/zh-Hant/docs/hub-oauth)）。也請在同一檔案中將 `HUB_ALLOWED_GROUPS` 設為允許其成員登入的群組（以逗號分隔）：未設定時，Hub 會拒絕所有登入。
3. 先用 `rdc repo up` 啟動儲存庫一次。接著以 root 身分在機器上安裝主機服務。請在 compose 檔案所在的資料夾中執行此指令，因為它會從那裡讀取儲存庫的設定：

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` 會帶上 shell 中已有的設定，因為單用 `sudo` 會捨棄它們。若缺少 Hub 啟動所必需的設定，指令會指出該設定，且不寫入任何內容。否則它也會啟動 Hub。

## 指令

| 指令 | 用途 |
|---|---|
| `sudo renet hub install <compose-file>` | 為 `install_as=systemd` 服務建立主機服務 |
| `sudo renet hub uninstall <compose-file>` | 移除服務。使用者資料根目錄會保留。 |
| `sudo renet hub gc <workspace-dir>` | 移除遭棄置的個人使用者資料根目錄（`--max-age`、`--dry-run`） |
| `sudo renet hub status` | 所有容器的 JSON 狀態 |
| `sudo renet hub stop <username>` | 停止某位使用者的容器 |
| `sudo renet hub signout <username>` | 立即結束某位使用者的登入。以 `--all` 取代使用者名稱則結束所有登入。 |

## 啟動旗標

| 旗標 | 預設值 | 意義 |
|---|---|---|
| `--idle-timeout` | `30m` | 移除閒置超過此時間的容器。其工作區與家資料夾保留。 |
| `--max-containers` | `30` | 同時執行的容器上限 |
| `--checkpoint` | 關閉 | 此版本中沒有作用：閒置的容器會被移除，其工作區保留 |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | 沒有標籤指定映像檔時使用的映像檔 |
| `--port` | `7112` | Hub 監聽連接埠 |

## 相關內容

- [Hub 設定](/zh-Hant/docs/hub-configuration)：範本、限制、掛鉤與模式
- [Hub OAuth](/zh-Hant/docs/hub-oauth)：提供者設定
- [Hub 維運](/zh-Hant/docs/hub-operations)：儀表板、稽核紀錄與清理
- [網路](/zh-Hant/docs/networking)
- [開發環境](/zh-Hant/docs/development-environments)
