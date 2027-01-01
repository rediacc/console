---
title: "安全模型：核准、金鑰變更與復原"
description: "為什麼有些指令要求觸碰通行密鑰、如何放行最長 8 小時、變更金鑰會怎樣，以及哪些可以復原。"
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: zh-Hant
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# 安全模型：核准、金鑰變更與復原

本頁說明用於解鎖與核准的通行密鑰、危險指令的核准模式、金鑰變更與復原。更完整的模型請參閱[安全模型](/zh-Hant/docs/security-model)。

## 通行密鑰角色

| 角色 | 通行密鑰 | 用途 |
|---|---|---|
| 解鎖金鑰 | 支援 PRF 的通行密鑰：安全金鑰、手機、iCloud 鑰匙圈、Google 密碼管理工具、1Password | 開啟設定檔 |
| 核准金鑰 | 任何通行密鑰，包含 Bitwarden | 簽署核准；永遠不能開啟設定檔 |

預設情況下，能解鎖的通行密鑰同時負責兩項工作。成員或組織可以要求使用獨立的核准金鑰。每位成員保有復原碼。建議在另一台裝置上備有獨立的核准金鑰。

## 核准

- **安全模式（預設）。** 每個危險指令觸碰一次。每次核准只簽署該指令，且只有效一次。
- **危險允許。** 由組織啟用（預設關閉）。成員可開啟 15 分鐘到 8 小時。在這段時間內，危險指令不需觸碰確認即可執行，下列例外情況除外。開啟期間顯示橫幅，設定檔鎖定時即結束。
- **不涵蓋的項目。** 即使開啟「危險允許」，主儲存庫（Grand repo）與刪除整個儲存庫仍會詢問，且「危險允許」不涵蓋 AI 提議的指令。AI 在某些步驟前會詢問成員，其他步驟可能不經詢問就執行。
- **排程例行工作。** 安全檢查、備份與健康檢查只會在已核准的機器與儲存庫上套用管理員預先核准的修復類型。其他任何操作都要等待人員處理。

## 哪些指令需要通行密鑰

在網頁主控台中，下列指令需要通行密鑰。其他所有指令不需要通行密鑰即可執行。預覽（`--dry-run`，或在給出 `--apply` 之前只做預覽的指令）不會變更任何內容，也不需要通行密鑰。

| 類別 | 指令 |
|---|---|
| 儲存庫 | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| 備份 | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| 機器 | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| 叢集與資料儲存區 | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| 設定檔與保險庫 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| 其他 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

有些指令只在特定情況下需要：

- **在原始儲存庫上執行，而非副本：**`repo merge` 和 `repo pull`。
- **使用會購買機器的選項時：**`repo push --provision` 和 `repo migrate --provision`。
- **使用會捨棄資料的選項時：**`ops up --discard-snapshots` 和 `ops up --discard-disks`。
- **使用讓機器指令執行更多操作的選項時：**`machine repair --with-backup`、`machine repair --window-override` 和 `machine restart-services --include-docker`。
- **使用密碼首次登入機器時：**`machine add --password`。

此清單說明指令如何確認，並不表示每個指令都能在網頁主控台中執行。

### 終端機中的 rdc

組織也可以讓 `rdc` 在終端機中要求通行密鑰。對應的開關是「組織安全」頁面上的**在終端機中要求通行密鑰**。自 5.0.0 版起建立的組織預設開啟此開關，更早建立的組織預設關閉。擁有者或管理員在確認身分後將其開啟，關閉則需要通行密鑰。

開關開啟期間：

- `rdc` 會在與網頁主控台相同的指令上詢問，當指令顯示機密（`--reveal`）或以機器密鑰連結設定檔（`vault enable --machine-secret`）時也會詢問。
- `rdc` 會印出一個連結和一組比對碼。在瀏覽器或手機上開啟連結，比對代碼並以通行密鑰確認。之後指令會繼續執行。
- 只有來自保險庫的設定檔才會詢問。僅是電腦上一個檔案的設定檔永遠不會詢問。
- 指令稿、排程以及以機器密鑰連結的電腦無法執行這些指令，因為那裡沒有人可以回應。`rdc` 會立即顯示錯誤並停止。要讓它們執行這些指令，唯一的方法是為整個組織關閉此開關。
- 沒有通行密鑰的人會立即收到錯誤。此人需在「保險庫」頁面新增通行密鑰，然後重新執行指令。如果組織只有一位擁有者，而此人沒有通行密鑰，也要先這麼做，關閉此開關時也一樣。

此開關用於防範操作失誤。它無法阻止持有遭竊裝置的人：5.0.0 版之前的 `rdc` 不會詢問，而遭人竄改的 rdc 可以略過這項詢問。請以磁碟加密和螢幕鎖保護裝置，並立即移除遺失的裝置。

## 金鑰變更

變更組織金鑰會產生四項影響：

1. 代碼經管理員比對的每位現有成員都會收到新金鑰。
2. 每個設定檔及其歷史都會以新金鑰重新加密。
3. 伺服器自身的密鑰會更換。
4. 已移除的成員什麼都收不到。

兩組代碼透過通話或當面比對：管理員輸入每位成員的代碼，每位成員則在使用新金鑰之前輸入保險庫代碼。伺服器不會列出其中任何一組代碼。組織也可以改為在金鑰變更後重新邀請每位成員。

## 哪些可以復原

![解鎖與復原途徑](/img/security-unlock-recovery.svg)

| 情況 | 復原方式 |
|---|---|
| 解鎖金鑰遺失，手邊有獨立的核准金鑰 | 用復原套件解鎖，用核准金鑰移除遺失的金鑰，然後新增解鎖金鑰 |
| 解鎖金鑰遺失，沒有核准金鑰 | 用復原套件解鎖，並在**金鑰槽位**頁面通報該金鑰遺失。3 到 7 天後可以移除，然後新增解鎖金鑰 |
| 復原套件遺失 | 用可運作的解鎖金鑰重新產生；先前列印的套件即失效 |
| 全部遺失 | 由擁有者或管理員重新加入該成員 |
| 最後一位金鑰持有者遺失全部 | 無法復原，因此才要求復原套件與第二位金鑰持有者 |
| 成員遭移除 | 其金鑰與權杖立即失效 |

若刪除解鎖金鑰、移除成員或成員退出會使金鑰持有者少於兩位且沒有復原碼，伺服器會拒絕該操作。

## 相關內容

- [安全模型](/zh-Hant/docs/security-model)
- [安全公告](/zh-Hant/docs/security-advisories#approvals)
- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
