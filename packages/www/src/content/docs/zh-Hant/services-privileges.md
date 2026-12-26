---
title: "權限與能力"
description: "Rediaccfile 函式能做什麼、操作人員如何授予更多權限，以及容器可以要求哪些能力標籤。"
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: zh-Hant
sourceHash: "cdaecf96720e54a1"
---

# 權限與能力

`up()` 與 `down()` 以通用使用者（`rediacc`）而非 root 身分執行，且在限制讀寫範圍的沙箱中。函式的環境是專門建立的：[服務](/zh-Hant/docs/services)中列出的變數、儲存庫的 `REDIACC_SECRET_*` 值，以及最小化的 `PATH`。任何情況下都無法使用 `sudo`。核心缺少沙箱功能的機器，會拒絕執行 `up()` 與 `down()`，而不是在不受限制的情況下執行。

## 哪些操作會失敗，以及如何修正

當某一行需要超出預設的權限時，該行會失敗，並顯示沙箱的錯誤。紀錄與 CLI 會印出對應的 Rediaccfile 行，以及用來授予權限的指令。

| Rediaccfile 做了什麼 | 看到的結果 | 修正方式 |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | 拿掉 `sudo`。該步驟可能根本不需要 root，否則就需要授予權限 |
| 對容器擁有的目錄執行 `chown` 或 `rm -rf` | `Operation not permitted` | 以 root 身分在一次性容器中執行該步驟：`renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| 在掛載點中寫入 `.env` 或其他檔案 | 成功，檔案屬於通用使用者 | 無需處理 |
| 讀取受保護的系統路徑或區塊裝置 | `Permission denied` | 請操作人員授予路徑權限 |
| 直接讀取檔案型機密 | `Permission denied` | 使用 compose `secrets:` 或 env 模式的機密 |
| 未授予裝置就執行 `nvidia-smi` | 找不到裝置 | 授予裝置，請參閱 [GPU](/zh-Hant/docs/gpu) |
| `sysctl -w` | `Permission denied` | 由管理員在機器上設定一次 |

## 授予更多存取權

只有操作人員能從儲存庫之外授予存取權：

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` 新增一個路徑，除非指定 `:rw`，否則為唯讀。機器會拒絕能觸及其他儲存庫、資料儲存區或 Rediacc 自身設定的路徑。
- `--root` 讓函式以 root 身分執行，不降低權限。冷備份會拒絕這類儲存庫。
- 除非操作人員在代理程式啟動前設定了 `REDIACC_ALLOW_GRAND_REPO`，否則代理程式無法授予 `--root`。
- 分叉一開始沒有任何已授予的權限。

## 宣告 Rediaccfile 的需求

以一行註解陳述需求。它僅是請求，不會授予任何權限：

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` 會比對宣告的需求與已授予的權限。若缺少任何一項，系統會在執行第一行之前就拒絕 `up()`，並在訊息中印出確切的授予指令。`down()` 永遠不檢查，因此被改過的註解無法阻擋操作人員的 `repo down`。`machine converge` 會以 `needs_lifecycle_grant` 略過這類儲存庫。

## 能力標籤

容器啟動時只有最少量的 Linux 能力。服務可用 compose 標籤要求更多：

| 標籤 | 授予 | 用途 |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`、`SYS_PTRACE`、`NET_ADMIN` | CRIU 檢查點與還原。此版本不接受 `--checkpoint`。請參閱[即時遷移規則](/zh-Hant/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` 與 `/dev/net/tun` | 容器內的 WireGuard 用戶端 |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

每個服務都使用主機網路，因此請將 WireGuard 通道限制在容器內的網路命名空間，避免它改動主機的路由。不論標籤怎麼寫，`privileged: true`、`pid: host` 與 `ipc: host` 等選項一律拒絕，儲存庫的 Docker 常駐程式會以 `403` 回應。

## 相關內容

- [服務](/zh-Hant/docs/services)
- [GPU](/zh-Hant/docs/gpu)
- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
