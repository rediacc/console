---
title: "帳戶安全與 API"
description: "登入方式、API 權杖、工作階段、權限模型與 CLI 驗證。"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: zh-Hant
sourceHash: "a28aac8898e51ee2"
---

# 帳戶安全與 API

Rediacc 在入口網站中驗證使用者身分，透過 API 權杖驗證指令稿與代理程式，並透過裝置代碼流程驗證 CLI。三個權限層決定各自能做什麼。

## 登入方式

![Auth Flow](/img/account-auth-flow.svg)

- **密碼。** 電子郵件與密碼。
- **登入連結。** 透過電子郵件寄送的免密碼連結，有效時間 15 分鐘。
- **雙重驗證。** 驗證器應用程式（TOTP）加上備用碼。啟用 2FA 後，登入需要密碼或登入連結，再加上 6 位數驗證碼。
- **連結帳戶。** 在**設定**中連結的 Google、GitHub、Microsoft 或 GitLab 帳戶，可以不用密碼登入。以這種方式開始的工作階段，必須先通過本機驗證要素（例如驗證器的驗證碼），才能變更認證資訊。請參閱[單一登入與連結帳戶](/zh-Hant/docs/single-sign-on)。

個人檔案、密碼與 2FA 請在[活動、工作階段與設定](/zh-Hant/docs/account-security-activity)中管理。

雙重驗證設定顯示備用碼之後，按**我已儲存備用碼**（`I've saved my codes`）按鈕，即會記錄您已保存這些代碼。帳戶設定中的**確認備用碼**按鈕可在日後完成同一件事。重新產生代碼會清除這項確認，安全性檢查清單中的「已儲存備用碼」一列也會隨之變更。組織的擁有者與管理員可在[組織安全](/zh-Hant/docs/organization-security)中查看成員的雙重驗證狀態。

## API 權杖

API 權杖用於驗證機器對機器的操作，例如授權啟用與狀態檢查。

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. 在入口網站開啟**權杖**，然後選取 **+ 建立權杖**。
2. 選擇權限範圍，並視需要選擇團隊。
3. 複製權杖。權杖值只顯示一次。

權杖會綁定第一次請求的 IP 位址，可以限制只能用於一個團隊，並在建立者離開組織時撤銷。

### 當 IP 位址變更時

權杖只接受自己綁定的位址，其他位址一律拒絕，例如網際網路服務供應商指派了新位址之後。

- **互動式終端機且已啟用 2FA。** CLI 會要求輸入 6 位數驗證碼，將權杖移到新位址，然後重新執行指令。移動權杖不接受備用碼。
- **指令稿與 CI。** 指令會失敗，並列出兩種解決方法：在互動式終端機中執行任一 `rdc` 指令一次（例如 `rdc auth status`）並輸入驗證碼，或執行 `rdc auth login`。
- **未啟用 2FA。** 權杖無法移動。`rdc auth login` 會核發新的權杖。
- **驗證碼錯誤。** 15 分鐘內輸錯 5 次會鎖定移動功能，第一次鎖定 5 分鐘，之後每次加倍，最長 1 小時。鎖定 4 次之後，在下一次執行 `rdc auth login` 之前，權杖無法移動。

每次移動都會連同舊位址與新位址記錄在入口網站的活動紀錄中。

## 登入 CLI

```bash
rdc auth login
```

指令會顯示一組代碼和一個位址，例如 `/account/authorize`。在瀏覽器中核准該代碼即完成登入，沒有圖形介面的機器也適用。若用於自動化，請以 `rdc auth login --token -` 傳入權杖，或設定 `REDIACC_TOKEN`。

[設定檔儲存空間](/zh-Hant/docs/config-storage)使用另一項核准，該核准綁定目前登入的帳戶，10 分鐘後失效。[安全模型](/zh-Hant/docs/security-model)說明了誰能看到什麼。

## 工作階段

| 工作階段 | 有效時間 | 續期方式 |
|---|---|---|
| Access | 15 分鐘 | 透過 Refresh 工作階段自動續期 |
| Refresh | 7 天 | 每次使用時輪替 |
| Elevated | 10 分鐘 | 需要重新驗證身分 |

提升權限的工作階段用來保護敏感操作：變更密碼與電子郵件、設定 2FA、移轉擁有權，以及具破壞性的管理操作。

## 權限層

![Permission Flow](/img/account-permission-flow.svg)

1. **系統角色。** 能否存取系統管理功能。
2. **組織角色。** 擁有者、管理員或成員。
3. **團隊角色。** 團隊管理員或成員。組織的擁有者與管理員不受團隊檢查限制。

對團隊資源的請求必須通過每一個適用的權限層。

## AI 代理程式

`rdc` 會根據環境訊號與上層處理程序，將每次呼叫判定為由人執行或由代理程式執行。代理程式取得的權限較少，且每一項決定都會寫入 CLI 的本機稽核紀錄，也就是執行 `rdc` 的機器上的一個檔案。請用 `rdc config audit verify` 檢查該紀錄。完整對照表請參閱 [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)。

## 相關內容

- [帳戶管理](/zh-Hant/docs/account-management)
- [活動、工作階段與設定](/zh-Hant/docs/account-security-activity)
- [單一登入與連結帳戶](/zh-Hant/docs/single-sign-on)
- [安全模型](/zh-Hant/docs/security-model)
- [發行通道](/zh-Hant/docs/release-channels)
