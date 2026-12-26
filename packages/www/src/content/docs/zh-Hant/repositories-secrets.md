---
title: "儲存庫機密"
description: "將部署時的認證資訊注入容器而不寫入儲存庫映像檔，並讓分叉無法取得它們。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: zh-Hant
sourceHash: "e76a68871a2026e5"
---

# 儲存庫機密

每個儲存庫的機密是部署時交給容器的認證資訊，不會寫入加密的儲存庫映像檔。它們與儲存庫資料分開存放，因此分叉永遠不會繼承。分叉的機密對照表一開始是空的，無法以正式環境的身分對外部服務行事。

機密只能寫入。無論是人或代理程式，`get` 只傳回 SHA-256 摘要，絕不傳回值。忘記的值請到密碼管理工具查詢，再行輪替。

若想依序操作設定、部署、驗證與輪替，請參閱[管理機密教學](/zh-Hant/docs/tutorial-managing-secrets)。

## 管理機密

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. 以 `--current ""` **設定**新的鍵。
2. 使用 `--current -`，並透過 stdin 傳入目前的值，證明您知道它，即可**取消設定**既有的鍵。若要**覆寫**某個鍵，請先取消設定，再設定新值。
3. 不知道原值時，改傳 `--rotate-secret` 進行**輪替**。此操作會以輪替記入稽核紀錄。`--current` 與 `--rotate-secret` 不能併用。

`-` 從 stdin 讀取值，可避免它留在 shell 歷史紀錄與處理程序清單中。一次呼叫只讀取一個值，因此覆寫需要兩個指令。機密絕不寫在命令列上。上方的 `DB_HOST` 是位址而非機密，所以它的值可以寫在指令中。

## 傳遞模式

| 模式 | 傳遞方式 | 適用情況 |
|---|---|---|
| `env` | 匯出為 `REDIACC_SECRET_<KEY>`，在 compose 中以 `${REDIACC_SECRET_<KEY>}` 引用 | 應用程式原本就從環境變數讀取的連線字串 |
| `file` | 寫入主機上存放於記憶體的檔案，透過 compose `secrets:` 掛載，於 `/run/secrets/<name>` 讀取 | 任何敏感內容。值不會出現在 `docker inspect` 或處理程序環境中 |

同時使用兩種模式的 compose 檔案：

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

小寫名稱（`stripe_live_key`）是容器內的檔名。主機路徑末端的大寫部分與 `secret set` 所給的 `--key` 相同。`renet compose` 會填入 `${REDIACC_NETWORK_ID}`。

## 隔離規則

- compose 的 `secrets:`、`configs:` 或 `env_file:` 路徑若指向其他儲存庫的機密目錄，會被拒絕，`--unsafe` 也無法覆寫。
- Rediaccfile 沙箱只能讀取自己儲存庫的機密。
- `rdc repo fork` 不會複製機密。請在分叉上執行 `rdc repo secret set`，給它自己的機密。

## 代理程式

`repo secret list` 與 `repo secret get` 以 MCP 工具的形式提供給 AI 代理程式，只傳回名稱與摘要。`set` 與 `unset` 仍只在 CLI 中提供，代理程式在此面對與人相同的 `--current` 關卡。關卡拒絕時，JSON 錯誤會在 `errors[].next.options[].run` 中附上指令，代理程式會原封不動轉達給使用者。請參閱 [AI 代理程式安全](/zh-Hant/docs/ai-agents-safety)。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [服務](/zh-Hant/docs/services)
- [指令速查表](/zh-Hant/docs/rdc-cheat-sheet#per-repo-secrets)
