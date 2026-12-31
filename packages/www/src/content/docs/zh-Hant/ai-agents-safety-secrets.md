---
title: AI 代理程式的機密、遮蔽與分叉
description: --current 前置條件、遮蔽替代值與各儲存庫專屬的機密如何防止 AI 代理程式讀取或替換認證資訊，以及分叉仍會繼承哪些內容。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: zh-Hant
sourceHash: "3b6944cdcea76b02"
---

敏感的變更遵循 `passwd(1)` 的規則：要變更機密，必須證明自己知道目前的值。人與代理程式都要通過同一道關卡，在鍵盤前操作也無法繞過。機密在讀取時也會被遮蔽，因此代理程式可以追蹤某個值，卻看不到它。

## `--current` 前置條件

1. 呼叫者以 `--current -` 透過 stdin 傳入目前的明文。
2. CLI 將它雜湊，並與已儲存值的摘要比對。
3. 相符就寫入變更。不相符則拒絕，並記入稽核紀錄。

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` 從 stdin 讀取值，使它不會出現在 shell 歷史紀錄與處理程序清單中。一次呼叫只讀取一個值，因此要先移除舊值，接著再以 `--current null` 表明目前沒有值。對於個別儲存庫的機密，這兩個指令是 `rdc repo secret unset <repo> --key <KEY> --current -` 和 `rdc repo secret set <repo> --key <KEY> --value - --current ""`。

從未取得舊值的代理程式無法通過這道關卡。這道關卡可阻擋悄悄輪替、阻擋試探明文（摘要回應中不含任何明文），也能攔下在正式環境 shell 中設定測試值的情況。

若要在沒有舊值的情況下輪替，須由人在互動式終端機執行 `rdc config field rotate --pointer <pointer> --new -`，或在 `rdc repo secret set` 加上 `--rotate-secret`。沒有終端機的代理程式與指令稿仍然需要 `--current`。

若要列出呼叫者必須視為敏感的欄位，請執行 `rdc config field list --sensitive --output json`。它會傳回每個指標範本及其種類（`secret`、`credential`、`pii` 或 `identifier`）。

### 下一步動作提示

前置條件失敗時，JSON 封套中會傳回 `errors[].next` 物件。代理程式應將 `next.options[].run` 原文轉告給人，而不是自行編造指令。輪替選項是給人執行的，代理程式執行時會被拒絕。欄位配置請參閱 [JSON 輸出](/zh-Hant/docs/ai-agents-json-output#structured-next-action-hints)。

## 遮蔽

`config show`、`config field get` 與 `config edit --dump --redacted` 等讀取動作，會針對機密欄位傳回替代值：

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 個字元的後綴是一個簡短的摘要。它能區分兩個值，但無法還原。`--reveal` 只有在互動式終端機上的人使用時才有效。代理程式會被拒絕；每次允許或拒絕都會記入稽核紀錄。

[入口網站聊天](/zh-Hant/docs/ai-console)也會在模型讀取之前，遮蔽工具輸出中的機密。遮蔽程式知道此對話已開啟之機密的確切值（種類為 `secret` 或 `credential` 的設定欄位，以及已登錄的儲存庫機密），並展開成常見的寫法；它也會遮蔽符合已知機密樣式的值，例如鍵值組、命令列旗標，以及 URL 中的認證資訊。模型只會讀到取代這些值的預留文字。

第二道檢查會掃描整個送出的提示詞，尋找已知的值。漏過第一道遮蔽的值會在這裡被取代，該事件會計為 `secret_redacted_late`。

閱讀聊天的人仍然看得到真實的輸出。每個被遮蔽的值會顯示為一個標籤，內容為「對 AI 隱藏：」加上該機密的名稱。按一下標籤即可在原處顯示該值。該值來自頁面已持有的輸出副本，不會發出任何請求去擷取它。

聊天本身也寫明了限制：已知的機密會對 AI 隱藏，但這並不保證每一個機密都會被隱藏。遮蔽程式沒有對應值或樣式的機密，會以明文送到模型，因此請盡可能不要讓認證資訊出現在檔案與指令輸出中（[儲存庫機密](/zh-Hant/docs/repositories-secrets)）。少於六個字元的機密並不總是會被遮蔽。

## Rediacc 不會隔離的部分

分叉一開始是父儲存庫的完全副本。程式碼、資料與 `.env` 檔案在分叉中完全相同。因此，儲存庫內用於第三方服務的長期認證資訊（付款金鑰、雲端存取金鑰），在分叉中工作的代理程式可以讀取，而第三方服務無法分辨分叉與正式環境。

| 界線 | 負責方 |
|---|---|
| 儲存庫資料、存取範圍、代理程式防護、稽核紀錄、部署時的機密注入 | Rediacc |
| 使用機密的應用程式程式碼，以及寫入映像檔的認證資訊 | 儲存庫開發人員 |

內建的緩解方式是[儲存庫機密](/zh-Hant/docs/repositories-secrets)。它們與儲存庫磁碟分開存放，不會複製到分叉中，因此分叉啟動時的機密對照表是空的。它們同樣受 `--current` 關卡保護。一個儲存庫中的 compose 檔案無法參照另一個儲存庫的機密。

兩個做法可以補上其餘缺口：

1. 不要把正式環境的認證資訊放在儲存庫本身的檔案中。提交到映像檔的 `.env`，或在 `up()` 期間寫入磁碟區的認證資訊，都會複製到每個分叉。請把現有的這類資訊移到儲存庫機密中。
2. 在應用程式允許的情況下，限制分叉的對外網路。新的分叉會套用 `registry` 政策：分叉本身連不到外部的任何地方，只有它的 Docker 常駐程式會下載映像檔。分叉本身仍可透過所在機器的名稱伺服器解析名稱，而 `none` 會連這一點也停用。`rdc repo policy set <fork> --egress` 可將它收窄為 `none`，或放寬為主機清單（[分叉的對外流量](/zh-Hant/docs/repositories-limits#fork-egress)）。

## 相關內容

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
- [AI 代理程式操作的稽核紀錄](/zh-Hant/docs/ai-agents-safety-audit)
- [加密設定檔儲存區](/zh-Hant/docs/config-storage)
