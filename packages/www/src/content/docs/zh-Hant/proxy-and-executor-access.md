---
title: 執行器存取與機器通行憑證
description: 人員與指令服務如何連到機器，以及如何限制 SSH 金鑰可以從哪些位址連線
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: zh-Hant
sourceHash: "2db6e84fc71217bb"
---

# 執行器存取與機器通行憑證

人員與指令服務使用短效通行憑證連到機器，組織可以限制每把 SSH 金鑰可從哪些網路位址連線。執行模型請參閱 [Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)。

## 機器通行憑證

機器通行憑證是一張有效期約 8 小時的 SSH 憑證，由組織管理員掌管的簽發機構簽署。機器信任該簽發機構，而不是個別金鑰。被移除的成員會在通行憑證到期時失去機器存取權；若使用緊急切斷，則會立即失去。

## 記錄主機身分

指令服務只連接已記錄主機金鑰的機器。主機金鑰若有變更，在管理員確認新金鑰之前一律拒絕連線。

```bash
rdc machine scan-keys <machine>
```

`--dry-run` 只顯示掃描結果，不會記錄。網頁主控台提供相同步驟，並顯示指紋供您確認。

## 限制來源位址

設定檔的 `access` 區段保存 SSH 金鑰允許的 IPv4 與 IPv6 範圍，可針對整個設定檔、個別金鑰或個別機器設定。之後，只有從執行器的連線位址使用金鑰時，機器才會接受。

1. 以代管執行器的範圍註冊金鑰：

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   這兩個範圍是代管執行器實際觀察到的對外位址範圍，並非公布的清單，因此可能變動。

2. 將金鑰指派給機器：

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`、`--ipv6` 與 `--clear-ranges` 用來調整該機器的範圍。

3. 先預覽，再將存取設定行寫入機器：

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. 以 `rdc machine access show <machine>` 讀取目前生效的設定行。

`machine setup` 會重新套用存取設定行，因此重建的機器會恢復原有限制。

## 遭拒絕的推送

| 錯誤 | 意義 | 處理方式 |
|---|---|---|
| `ACCESS_LOCKOUT` | 推送會把目前的 SSH 工作階段鎖在外面，因為它的位址不在使用中金鑰的範圍內。不會寫入任何內容。 | 將目前位址加入範圍，或從允許的位址推送 |
| `ACCESS_FILE_CHANGED` | 期間機器上的檔案已變更。未套用任何內容。 | 重試推送 |

## 相關內容

- [Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)
- [安全模型](/zh-Hant/docs/security-model)
- [網頁主控台](/zh-Hant/docs/web-console)
