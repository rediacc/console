---
title: "工具"
description: "透過 SSH 同步檔案、開啟終端機、建立連接埠通道，以及將 VS Code 連接到機器與儲存庫。"
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: zh-Hant
sourceHash: "968cd9b127ce6f47"
---

# 工具

這些指令涵蓋機器與儲存庫的日常工作：`repo sync` 傳輸檔案，`term` 開啟 shell，`repo logs` 與 `repo exec` 連到容器，`vscode` 開啟編輯器。它們全部透過 SSH 執行。CLI 的自我更新請參閱[安裝](/zh-Hant/docs/installation)。

## 同步檔案

`repo sync` 透過 SSH 使用 rsync。遠端路徑相對於儲存庫的掛載點。

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

上傳時 `--local` 可接受多個路徑。`--remote` 與 `--remote-file` 不可同時使用，且 `--remote-file` 只接受一個本機檔案。

| 選項 | 說明 |
|--------|-------------|
| `--dry-run` | 只預覽變更，不傳輸 |
| `--mirror` | 刪除目的地多出的檔案；僅適用於來源為目錄時 |
| `--verify` | 傳輸後驗證總和檢查碼 |
| `--exclude <patterns...>` | 略過符合的路徑 |

## 開啟終端機

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

指定機器名稱會在伺服器上開啟 shell。指定儲存庫名稱會在儲存庫沙箱內開啟 shell，`DOCKER_HOST` 設為該儲存庫自己的常駐程式，因此 `docker ps` 只列出它的容器。`-c` 執行一個指令後結束。

## 連到容器

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

兩個指令都用 `-c` 指定容器。`repo logs` 另接受 `--lines <n>` 與 `--timestamps`。`repo exec` 接受 `-i` 以保持 stdin 開啟（shell 需要），以及 `-u <user>`。

整台機器上的容器狀態可由 `rdc machine status server-1 --containers` 取得。

## 轉送連接埠

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

通道會開啟一個可連到容器的本機連接埠。未指定 `--port` 時，指令會偵測單一執行中容器的連接埠。

## 使用 VS Code

安裝 [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) 擴充功能，然後執行：

```bash
rdc vscode connect my-app
```

此指令會找到 VS Code、寫入 SSH 設定，並在儲存庫路徑開啟 Remote SSH 視窗。相關指令：

`rdc vscode list` 顯示它建立的連線，`rdc vscode cleanup --all` 移除全部連線，`-c <name>` 移除其中一個，`rdc vscode check` 驗證 VS Code 與擴充功能。

### 在瀏覽器中使用 VS Code

沒有本機 VS Code 時，可讓編輯器在儲存庫沙箱內執行，再用任何瀏覽器開啟：

```bash
rdc vscode connect my-app --browser
```

編輯器伺服器只需在機器上安裝一次，並在沙箱內執行，因此檔案樹與終端機看到的正是儲存庫所看到的內容。瀏覽器會透過 SSH 通道，以該工作階段專屬的網址開啟。通道關閉後伺服器仍繼續執行，因此重新連線時會沿用它。以 `rdc vscode serve status my-app` 與 `rdc vscode serve stop my-app` 管理。

| 選項 | 說明 |
|--------|-------------|
| `--no-open` | 輸出網址，不開啟瀏覽器 |
| `--url-only` | 為指令稿輸出一行網址並維持通道 |
| `--server-provider <id>` | `openvscode`（預設）或 `code-server` |
| `--server-archive <file>` | 從機器上已有的 tarball 安裝，不需網際網路 |

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)
- [速查表](/zh-Hant/docs/rdc-cheat-sheet)
- [疑難排解](/zh-Hant/docs/troubleshooting)
