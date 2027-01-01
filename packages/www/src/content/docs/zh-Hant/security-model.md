---
title: 安全模型
description: 在設定檔儲存空間中誰能看到什麼、金鑰的範圍、危險指令如何核准，以及哪些可以復原。
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: zh-Hant
sourceHash: "3b5fc7f8d9da3501"
---

# 安全模型

本頁說明設定檔儲存空間保護什麼、哪把金鑰開啟什麼、危險指令如何核准，以及哪些可以復原。設定方式請參閱[設定檔儲存空間](/zh-Hant/docs/config-storage)；工作階段與權杖請參閱[帳戶安全與 API](/zh-Hant/docs/account-security)。

## 基本規則

一把組織金鑰加密所有團隊的設定檔；開啟[團隊隔離](/zh-Hant/docs/config-storage#team-isolation)時，則是每個團隊一把金鑰。伺服器只儲存密文。它永遠不持有其中任何一把金鑰、成員的解鎖密鑰或成員的私密金鑰，因此無法解密任何設定檔。代管指令服務在運作期間，會在其工作記憶體中開啟設定檔的部分內容。對於 AI 聊天，開啟的是整個設定檔，但在 AI 供應商的金鑰中只開啟使用中的那一把。[它開啟什麼、持續多久](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。

## 誰能看到什麼

![金鑰階層](/img/security-key-hierarchy.svg)

![誰能看到設定檔內容](/img/security-who-can-see.svg)

| 攻擊者掌握 | 能否看到設定檔內容 | 原因 |
|---|---|---|
| 僅有資料庫副本 | 否 | 設定檔資料不儲存在資料庫中 |
| 資料庫與物件儲存 | 否 | 沒有成員的解鎖金鑰，僅靠伺服器自身的各層並不足夠 |
| 伺服器完全遭入侵 | 無法從儲存的資料取得 | 伺服器上沒有組織金鑰、解鎖密鑰或私密金鑰。提供遭竄改網頁應用程式的伺服器，可以在設定檔解鎖期間使用該金鑰（[任何設計都無法阻擋的情況](/zh-Hant/docs/security-model-console#what-no-design-can-stop)） |
| 已移除成員的裝置 | 先前已拉取的內容 | 下一次金鑰變更後什麼都拿不到 |
| 外洩的代理程式認證資訊 | 最多一個設定檔，以該使用者身分 | 請參閱[安全模型：代理程式與政策](/zh-Hant/docs/security-model-agents) |

伺服器仍能看到中繼資料（設定檔 ID、團隊、版本、時間戳記、大小），並可拒絕或延遲請求，也可刪除設定檔。每個儲存的資料區塊都綁定其儲存區、設定檔、團隊與版本，因此伺服器無法在不被發現的情況下調換或編輯，CLI 也會拒絕比它看過的版本更舊的版本。

## 金鑰範圍

![金鑰範圍](/img/security-key-scope.svg)

- 預設情況下，每個組織有一個設定檔儲存區與一把組織金鑰。此時團隊是伺服器端的存取控制，不是獨立的金鑰。使用[團隊隔離](/zh-Hant/docs/config-storage#team-isolation)時，每個團隊有自己的儲存區與金鑰。
- 每位成員有一把個人金鑰，用來取得組織金鑰；成員的每一種解鎖方式（解鎖金鑰或復原碼）都能開啟它。
- 每個設定檔有自己的內容金鑰，因此針對一個設定檔的存取授權不能開啟其他設定檔。
- 一個機器密鑰註冊一台無頭主機，並以產生它的成員身分行事。

## 核准與通行密鑰

每個危險指令需要觸碰一次核准金鑰，組織可以允許限時例外。角色與模式請參閱[安全模型：核准、金鑰變更與復原](/zh-Hant/docs/security-model-approvals)。每位成員保有復原碼。建議在另一台裝置上備有獨立的核准金鑰。

## 政策

組織政策再經團隊政策限縮後，是代理程式可執行動作的上限。政策以加密方式儲存，因此伺服器無法讀取。只有擁有者與管理員（以及各團隊的團隊管理員）可以寫入，且需要雙重驗證（2FA）、提升權限的工作階段與一次核准。詳情請參閱[安全模型：代理程式與政策](/zh-Hant/docs/security-model-agents#policy)。

## 代理程式與遠端 MCP

遠端 MCP 網址指向一項存取授權，不帶任何金鑰。認證資訊放在標頭中傳送，網址中帶有認證資訊會被拒絕。存取授權預設 7 天後到期。外洩的認證資訊在存取授權到期或撤銷前，可以該使用者身分操作該一個設定檔。詳情請參閱[安全模型：代理程式與政策](/zh-Hant/docs/security-model-agents#agents-and-remote-mcp)。

## 金鑰變更

變更組織金鑰會重新加密每個設定檔，已移除的成員什麼都收不到（[詳情](/zh-Hant/docs/security-model-approvals#key-change)）。

## 哪些可以復原

遺失的裝置或解鎖金鑰，可透過復原套件復原。遺失全部的成員由擁有者或管理員重新加入。若最後一位金鑰持有者遺失全部，就沒有任何東西可以復原。請參閱[復原](/zh-Hant/docs/security-model-approvals#what-is-recoverable)。

## 相關內容

- [安全模型：代理程式與政策](/zh-Hant/docs/security-model-agents)
- [安全模型：核准、金鑰變更與復原](/zh-Hant/docs/security-model-approvals)
- [安全模型：主控台、機器與瀏覽器](/zh-Hant/docs/security-model-console)
- [設定檔儲存空間](/zh-Hant/docs/config-storage)
- [帳戶安全與 API](/zh-Hant/docs/account-security)
