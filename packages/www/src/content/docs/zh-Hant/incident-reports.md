---
title: "事件報告：分階段、經簽署且可驗證"
description: "以 JSON、STIX 2.1 或 PDF 產生事件的早期預警、通報與最終報告，經過簽署並可驗證，欄位對應 NIS2 與 GDPR。"
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: zh-Hant
sourceHash: "e5e95424f08100dd"
---

# 事件報告

已宣告的事件（[事件應變](/zh-Hant/docs/incident-response)）會產生三個階段的報告，用於向主管機關申報。在 Rediacc 代管的帳戶上，這些報告規劃中，尚未提供。Rediacc 根據證據產生這些文件。事件是否重大或是否需要通報，仍由客戶判斷，每份報告都會註明這一點。Rediacc 不會代表客戶向任何機關申報。

## 階段

每個階段都包含前一階段的章節。

| 階段 | 期限 | 新增內容 |
|---|---|---|
| 早期預警 | 知悉後 24 小時 | 標頭、時間軸、入侵指標、疑似惡意行為與跨境影響 |
| 通報 | 知悉後 72 小時 | 初步評估、資料影響與 ATT&CK 技術 |
| 最終報告 | 通報後一個曆月 | 根本原因與緩解措施 |

最終報告接續在通報之後，因此請先產生通報。每一項事實都會註明得知方式：在證據中觀察到、由客戶輸入，或推論而得。推論的事實附有可信度與理由。評估內容、資料類別、會員國、疑似原因、已採取的行動、聯絡窗口與攻擊技術，需在產生報告前於事件頁面輸入。

## 產生報告

在可使用報告的情況下，產生方式如下：

1. 開啟事件頁面，填寫該階段需要客戶提供的內容。
2. 下載所需格式的階段報告，或執行：

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` 只能與 `--stage` 搭配使用，預設為 `json`。檔案以報告 ID 命名。

| 格式 | 用途 |
|---|---|
| JSON | 標準且可驗證的形式 |
| STIX 2.1 | 供威脅情報工具使用的指標套件 |
| PDF | 可閱讀的文件，每頁頁尾附有免責聲明、QR 碼和報告雜湊值 |

PDF 報告支援網站的所有語言。

## 驗證報告

每份報告都經過簽署，因此簽署後的任何變更都能被偵測到。有三種檢查方式：

- **驗證頁面。** PDF 上的 QR 碼會開啟 `/account/verify/report/<id>`。檢查在瀏覽器中進行，不會上傳任何資料。JSON 檔案會完整檢查。PDF 只能比對其報告雜湊值，因此請驗證產生它的 JSON。
- **CLI。** 針對 JSON 報告：

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  當內容或簽章不符時，指令以 `1` 結束。
- **證據戳記。** 每份報告內附有該時段的**驗證證據**結果。

## 欄位對應

報告欄位對應到 NIS2 第 23 條第 4 項與 GDPR 第 33 條第 3 項，因此內容可以直接沿用，不需重新輸入。DORA 重大事件範本（Implementing Regulation (EU) 2025/302，附件一）是另一套獨立的報告，有自己的編號欄位，並不由 NIS2 的階段對應而來。例如，知悉時間對應到 NIS2 第 23 條第 4 項第 a 款與 GDPR 第 33 條第 1 項，事件經過則對應到第 23 條第 4 項第 d 款與第 33 條第 3 項第 a 款。某個欄位在某項法規中沒有對應項目時，會說明原因。

## 報告不主張的事項

- 流量紀錄能證明資料量與目的地，不能證明內容。
- 事件是否重大或是否需要通報，由客戶判斷。

## 相關內容

- [事件應變](/zh-Hant/docs/incident-response)
- [鑑識](/zh-Hant/docs/forensics)
- [資安事件應變](/zh-Hant/docs/security-incident-response)
