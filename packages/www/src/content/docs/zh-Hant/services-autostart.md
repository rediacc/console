---
title: "開機自動啟動"
description: "機器開機時自動掛載儲存庫並啟動其服務。"
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: zh-Hant
sourceHash: "9bc1fad33a3b86cb"
---

# 開機自動啟動

沒有自動啟動時，機器重新開機後必須手動掛載儲存庫並啟動服務。啟用自動啟動後，機器會在開機時掛載儲存庫、啟動其 Docker 常駐程式並執行 `up()`。關機時則執行 `down()`、停止各常駐程式並關閉加密磁碟區。

啟用自動啟動會在機器磁碟上儲存該儲存庫的金鑰檔案。任何擁有機器 root 權限的人都能不用磁碟金鑰掛載該儲存庫。請先依您的威脅模型權衡此風險。

## 啟用與停用

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

自動啟動開啟期間，磁碟金鑰仍然有效。停用會移除已儲存的金鑰。

## 在機器之間傳輸之後

在 `repo push`、`repo pull` 或遷移之後，新機器上的金鑰檔案不再相符。啟用自動啟動時，`rdc repo up` 會偵測到這一點並重新產生金鑰檔案，印出 `Refreshing keyfile credential for <guid>`。磁碟金鑰絕不會改變。自動啟動關閉時會略過此檢查。檢查失敗也不會阻擋部署。

## 開機後的復原

定期執行的協調程式會復原開機後停擺的儲存庫。請參閱[自動啟動與復原](/zh-Hant/docs/autostart-recovery)。

## 相關內容

- [服務](/zh-Hant/docs/services)
- [自動啟動與復原](/zh-Hant/docs/autostart-recovery)
- [儲存庫](/zh-Hant/docs/repositories)
