---
title: "資料主權"
description: "Rediacc 的自架架構如何支援全球各司法管轄區的資料落地與主權要求。"
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: zh-Hant
sourceHash: "3326dac0ddf1fdf6"
---

許多國家要求個人資料在境內儲存與處理，或限制傳輸到境外。Rediacc 中的儲存庫資料留在客戶選擇的機器上，因此把機器放在所要求的司法管轄區，資料就留在該地。分叉在同一台機器上建立，備份則送往 Rediacc 代管的儲存區，或客戶設定的目的地。

本頁列出相關法律。特定部署是否符合某項法律，取決於機器與備份目的地的位置，而這由客戶決定。

## 自架帶來的改變

| 屬性 | 代管 SaaS | 自架 Rediacc |
|----------|-------------|---------------------|
| 儲存庫資料位置 | 供應商的資料中心 | 客戶的機器 |
| 儲存庫資料的跨境傳輸 | 視供應商而定 | 執行中的資料沒有跨境傳輸，[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天所讀取的內容除外。使用 Rediacc AI 時，聊天內容會傳送至 Anthropic，它可以在美國、歐洲、亞洲及澳洲處理這些內容，並在美國儲存資料。備份送往帳戶區域或客戶選擇的目的地 |
| 加密認證資訊 | 通常由供應商管理 | 保存在客戶的設定檔中 |
| 預備環境副本 | 可能脫離客戶控制 | 在同一台機器上分叉 |

## 哪些不在本機

Rediacc 帳戶服務（入口網站、授權、稽核紀錄、選用的設定檔儲存區）由 Rediacc 代管於註冊時選擇的區域。它保存帳戶資料、加密的設定 blob，以及（使用 Rediacc 代管的備份儲存空間時）加密的備份。它無法讀取其中的儲存庫資料。[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天則不同：它們在運作期間以可讀形式處理指令、指令輸出及其所讀取的內容。各類資料的存放位置，以及哪些配置有保證、哪些僅盡力而為，請參閱[資料區域](/zh-Hant/docs/data-regions)。

除非客戶在自己的伺服器上執行，否則該服務在美國公司 Cloudflare 的平台上執行。在 EU 區域，設定檔、代管備份與稽核檔案儲存在歐盟境內。設定檔與備份以客戶持有的金鑰加密；帳戶資料在 Cloudflare 端可讀取。每個附有帳戶的方案都可以改為在自己的伺服器上執行帳戶服務：請參閱[地端部署安裝](/zh-Hant/docs/on-premise)。這樣的伺服器需要 Rediacc 簽署的憑證。憑證失效後，機器不再接受來自此伺服器的新授權或續期授權。複製與移動儲存庫也會暫停，直到憑證續期。執行中的應用程式照常運作。

## 司法管轄區

每一列列出法律，以及自架所因應的規則類型。引以為據之前，請查核現行條文。

| 司法管轄區 | 法律 | 相關規則 |
|--------------|-----|---------------|
| 歐盟 | [GDPR](https://gdpr-info.eu/) | 傳輸到 EU/EEA 境外需要傳輸機制。請參閱 [GDPR 法規遵循](/zh-Hant/docs/legal-gdpr)。 |
| 中國 | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | 跨境傳輸可能需要安全評估。 |
| 巴西 | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | 安全措施與受限的國際傳輸。 |
| 印度 | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | 政府可限制將資料傳輸至其指定的國家。 |
| 土耳其 | [KVKK](https://kvkk.gov.tr/en/) | 國際傳輸受限制。 |
| 南韓 | [PIPA](https://www.pipc.go.kr/eng/index.do) | 儲存與傳輸中的個人資料須加密。 |
| 日本 | [APPI](https://www.ppc.go.jp/en/legal/) | 傳輸須確保接收方提供充分保護。 |
| 澳洲 | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | 關於境外揭露的 APP 8 與關於安全的 APP 11。 |
| 阿拉伯聯合大公國 | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | 安全措施與受限的傳輸。 |
| 沙烏地阿拉伯 | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | 傳輸限制，並期望資料在地化。 |
| 新加坡 | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | 合理的安全措施與傳輸限制。 |
| 俄羅斯 | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | 俄羅斯公民的個人資料須儲存在俄羅斯境內的伺服器上。 |

對要求加密或安全措施的法律，Rediacc 提供的技術措施是每個儲存庫各自的靜態加密與隔離。

## 讓資料留在管轄區內

1. 在法律要求的國家或區域執行機器。
2. 將備份目的地指向同一司法管轄區內的儲存空間。請參閱[備份目的地](/zh-Hant/docs/backup-destinations)。
3. 選擇符合法律要求的帳戶區域。此選擇無法更改。

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [資料區域](/zh-Hant/docs/data-regions)
- [GDPR 法規遵循](/zh-Hant/docs/legal-gdpr)
