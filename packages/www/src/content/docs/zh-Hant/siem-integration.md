---
title: SIEM 整合
description: 將 Rediacc 稽核事件傳送到 Splunk、OpenSearch、Sentinel 或任何相容 OpenTelemetry 的 SIEM，並在入口網站中查看相同事件。
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: zh-Hant
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM 整合

每個帳戶層級事件（登入、設定檔儲存空間、授權）與每個機器層級的 CLI 操作（`cli.repo.up`、`cli.repo.fork`、`cli.backup.push`、`cli.term.session`）都儲存在帳戶伺服器的稽核紀錄中，同時以 OpenTelemetry 紀錄的形式發出。指向帳戶伺服器的 OpenTelemetry Collector 會將這些紀錄轉送到 Splunk、OpenSearch、Microsoft Sentinel、AWS CloudWatch 或任何其他 SIEM。

收集器參考部署位於公開儲存庫的 [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector) 底下。

## 紀錄屬性

事件類型是封閉清單，新增類型需要經 CI 把關的程式碼變更，因此規則撰寫者可以依賴這套詞彙。

| 屬性 | 意義 |
|---|---|
| `event.domain` | 一律為 `rediacc.audit`；可依此篩選以忽略其他紀錄 |
| `event.name` | 事件類型，例如 `cli.repo.up` |
| `event.source` | `cli`、`api`、`system` 等 |
| `enduser.id` | 發起操作的使用者 |
| `organization.id`、`team.id` | 組織與團隊範圍 |
| `audit.data.*` | 攤平後的操作詳情 |

## 建置管線

1. 部署收集器：

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   它在 `:4318`（OTLP over HTTP）監聽，預設將紀錄顯示在自身的輸出中，方便先檢查管線。

2. 用環境變數讓帳戶伺服器指向它，然後重新啟動伺服器。地端伺服器在其處理程序環境中設定此變數。

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. 在 `config.yaml` 中取消註解一個匯出器，在 `logs` 管線中用它取代 `debug`，然後重新啟動收集器。該檔案附有 OpenSearch、Splunk HEC、AWS CloudWatch Logs 與 Microsoft Sentinel（透過 Azure Monitor 匯出器）的範例。任何接受紀錄的 [contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) 也可以使用。

密碼、權杖與機密等敏感鍵在匯出前會在收集器中遮蔽。

## 偵測規則

這些事件適合 [Sigma](https://sigmahq.io) 規則，`sigma-cli` 可將其轉換為各 SIEM 的原生查詢。以下規則比對失敗的儲存庫分叉：

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## 可靠性

事件送出後不等待回應。收集器中斷永遠不會阻擋 Rediacc 請求或使其失敗，每個事件仍保存在稽核紀錄中。收集器中的批次處理與重試可涵蓋短暫中斷。

## 法規遵循

稽核管線是 GDPR 第 30 條、SOC 2 CC6.1 與 CC7.2、PCI DSS Req 10 以及 NIS2 第 21 條等存取紀錄與監控控制措施的輸入來源。事件時間軸、時限計時與分階段報告是另外的功能（[事件應變](/zh-Hant/docs/incident-response)）。

## 主控台稽核

**/account/console/audit** 是入口網站內檢視透過網頁主控台執行之操作的頁面，供擁有者與管理員使用。它回答誰執行了什麼，是接上 SIEM 之前最快的檢查方式。

1. 閱讀紀錄：指令執行、設定檔與政策儲存、加強驗證與顯示機密，最新的排在最前面，包含時間、類型、執行者、目標與詳情。執行者為代理程式或支援人員時會另行標示。
2. 依事件類型或執行者使用者 ID 篩選，並選取**載入更多**查看較舊的紀錄。
3. 檢查雜湊鏈。每一天顯示完整、已斷裂或尚未壓縮，無法讀取的紀錄會計數。

方案不含稽核功能的組織會看到每日紀錄數量的預覽以及訂閱頁面的連結。

## 相關內容

- [監控](/zh-Hant/docs/monitoring)
- [鑑識](/zh-Hant/docs/forensics)
- [安全模型](/zh-Hant/docs/security-model)
