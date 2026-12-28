---
title: 設定檔儲存空間的註冊與同步
description: "將 CLI 連接到設定檔儲存空間，沒有瀏覽器的伺服器也可以（使用機器密鑰），還能離線讀取及還原版本。"
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: zh-Hant
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# 註冊與同步

`rdc vault enable` 會將目前使用中的 CLI 設定檔連接到加密儲存區。連接之後，每個指令執行時都會同步設定檔，離線也能讀取，舊版本可以還原。

## 連接 CLI

1. 用 `rdc auth login` 登入。
2. 執行 `rdc vault enable`。CLI 會印出一個連結和一組**配對碼**，例如 `7KQ2-M9XD-P4RT`。
3. 在已登入同一帳戶的瀏覽器中開啟連結，輸入終端機上的配對碼。
4. 用解鎖金鑰解鎖。
5. CLI 會把裝置金鑰存入作業系統的鑰匙圈，並回報成功。

此請求 10 分鐘後過期，按 Ctrl+C 可取消。CLI 與瀏覽器不會直接通訊，因此在沒有瀏覽器的伺服器上、在瀏覽器位於 Windows 端的 WSL 中，或用手機，都可以完成。被掉包的連結通不過配對碼比對，不會釋出任何內容。

儲存區是空的時候，啟用作業會以本機設定檔寫入初始內容，再拉回來以證明往返無誤。當伺服器副本仍是空的時候（例如剛在入口網站完成首次設定後），CLI 會詢問是否要將本機設定檔上傳到其中。儲存區已有內容時，啟用作業會與其比對，若有實質分歧就中止，除非加上 `--force`。`--config-id <id>` 可接上既有的設定檔。

## 無頭主機（headless）

沒有瀏覽器的伺服器或 CI runner 以機器密鑰註冊。

1. 在儲存區已解鎖時，於**機器密鑰**頁面產生密鑰。`RM1-` 開頭的密鑰只會連同 id 顯示一次，適用範圍限於入口網站中選取的團隊。
2. 為同一團隊建立具有 `config:enroll` 權限範圍的 API 權杖。其他團隊的權杖無法註冊該密鑰。
3. 註冊：

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

密鑰取自 `REDIACC_MACHINE_SECRET`，其次是標準輸入，再其次是隱藏的輸入提示，絕不作為命令列引數。機器密鑰代表產生它的成員行事。撤銷密鑰會停止新的註冊，並使它的權杖失效。

## 離線讀取與寫入

- **離線可以讀取**加密快取，並顯示資料可能過舊的警告，註明快取的版本與時間。
- **寫入需要伺服器**，連不上時一律失敗。指令成功即代表變更已存到伺服器上。
- **同時編輯**：兩台機器的編輯會透過拉取、重播、推送來合併，因此不會覆寫他處同時進行的編輯。
- **本機設定檔**若沒有 `remote` 區塊，可完全離線運作。

## 密封的本機快取

啟用遠端的設定檔預設會密封存放在磁碟上。快取檔案中的每一項機密都以密文儲存，加密用的隨機金鑰保存在作業系統的鑰匙圈中（Secret Service、Keychain、DPAPI 或 Linux 核心鑰匙圈）。機器與儲存庫名稱等公開欄位仍可讀取，因此列出它們不需要金鑰。

- **下次寫入時才會密封。** 既有的遠端設定檔會在下次儲存時密封（包括快取更新），其 `.bak` 副本也會以密封後的內容覆寫。本機設定檔不會以這種方式密封。
- **選用的主密碼。** `rdc config master-password set` 在鑰匙圈金鑰之上再加一道密碼，`change` 與 `remove` 用於管理。密碼由輸入提示或 `--password-file` 讀取，絕不由帶值的旗標讀取。
- **停用密封。** `rdc config seal off` 讓設定檔保持不密封，`rdc config seal on` 重新密封，`rdc config seal status` 顯示狀態。
- **鑰匙圈金鑰遺失時**（例如重新開機清空了 Linux 核心鑰匙圈），CLI 會再次從儲存區拉取設定檔，以新金鑰密封，並印出一次通知。離線時仍可列出內容，讀取機密則會要求執行 `rdc vault refresh`。金鑰遺失後，已儲存的 API 權杖無法讀取，請執行 `rdc auth login`。
- **`REDIACC_SECRET_STORE=file` 會停用密封。** 金鑰會以明文放在設定檔旁，因此寫入時不密封並顯示通知，`rdc config seal on` 會失敗。
- **停用儲存區**（`rdc vault disable` 或 `--local`）會解除設定檔的密封，並移除鑰匙圈項目。

## 同步的內容

設定檔中的所有內容都會同步，但以下僅限本機裝置的欄位除外：`schemaVersion`、`version`、`remote`、`encryption`、`renetPath`、`credentials.masterPasswordVerifier`、`account.accountServer` 與 `account.e2ePublicKey`。

## 版本與還原

伺服器為每個設定檔保留最近 50 個版本。

```bash
rdc vault versions
rdc vault restore <version>
```

還原會把舊內容發布為目前版本之上的新版本，每台裝置在下次拉取時都會收到。`rdc vault status` 顯示連線狀態，`rdc vault disable` 中斷連線。

## 相關內容

- [設定檔儲存空間](/zh-Hant/docs/config-storage)
- [設定檔儲存空間的金鑰與復原](/zh-Hant/docs/config-storage-keys)
- [設定檔結構](/zh-Hant/docs/architecture-config)
