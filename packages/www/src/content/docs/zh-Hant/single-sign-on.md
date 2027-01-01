---
title: 單一登入與連結帳戶
description: "使用 Google、GitHub、Microsoft 或 GitLab 登入，透過組織自己的 OpenID Connect 提供者登入，或在自架伺服器上透過 SAML 或 LDAP 登入。內容也涵蓋連結帳戶，以及工作階段如何維持綁定於單一組織。"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: zh-Hant
sourceHash: "df304669e9657c77"
---

# 單一登入與連結帳戶

社群帳戶登入讓使用者以現有的 Google、GitHub、Microsoft 或 GitLab 帳戶進入入口網站。所有方案皆可使用。只有伺服器已設定的供應商，才會出現在登入頁面上。

## 社群帳戶登入
<!-- proof: identity-route, github-min-age -->

1. 在登入頁面選擇某個供應商的**使用 … 繼續**。
2. 供應商徵求您的同意後返回 Rediacc。
3. 位於 **/account/sso/continue** 的簡短確認頁面完成登入。

每個供應商都必須能證明電子郵件地址屬實，無法證明的供應商帳戶會被拒絕：

- **Google。** 電子郵件必須已驗證。
- **GitHub。** 帳戶需要已驗證的主要電子郵件，且建立至少 7 天。
- **Microsoft。** 接受個人與公司帳戶。帳戶以租用戶與物件 ID 識別，因此同一人在兩個租用戶中算作兩個帳戶。
- **GitLab。** 電子郵件必須已在 gitlab.com 上確認。

帳戶是以供應商的固定 ID 識別，絕不以電子郵件識別，因此在供應商端變更電子郵件，不會改變它開啟哪個 Rediacc 帳戶。

## 連結到現有帳戶
<!-- proof: identity-route -->

即使供應商的電子郵件與現有 Rediacc 帳戶相符，也不會自動連結。只有完成下列其中一項後才會連結：

- 瀏覽器已持有該帳戶的工作階段。
- 輸入寄到該帳戶電子郵件地址的 6 位數驗證碼。

沒有帳戶的電子郵件，在開放註冊的地方會建立帳戶，並將電子郵件標記為已驗證。來自[禁止提供的國家／地區](/zh-Hant/docs/installation#closed-countries)時，不會建立帳戶。在帳戶僅供工作用途的國家／地區，社群帳戶登入不會建立帳戶：首次註冊需要電子郵件地址，並確認用於工作。在公司模式的執行個體上，註冊是關閉的，社群帳戶登入在擁有者啟用前保持停用。

**設定**列出已連結的帳戶。解除連結會結束所有透過該供應商登入的工作階段。僅剩的唯一登入方式無法解除連結，因此要先設定密碼或另一個供應商。

## 認證資訊鎖定
<!-- proof: local-factor-refusal, social-session-hours -->

以社群帳戶開始的工作階段，不能直接變更認證資訊。在該工作階段通過本機驗證要素之前，凡是要求變更密碼、註冊通行密鑰、設定或停用雙重驗證、變更電子郵件、處理復原資料或解除帳戶連結，都會遭拒並回應 403 `LOCAL_FACTOR_REQUIRED`。在同一工作階段中重新輸入驗證器的驗證碼或使用通行密鑰，即可解除鎖定 10 分鐘。登入連結或密碼不算數，其他工作階段的驗證也無效。

社群帳戶工作階段在登入 12 小時後結束，不論期間是否使用。

## 綁定組織的工作階段
<!-- proof: org-gate -->

每個工作階段屬於一個組織，在登入時決定。若有多個組織且未指定，工作階段會綁定最近使用的那一個。

- 對其他組織的請求會回應 403 `ORG_SESSION_MISMATCH`，入口網站會鎖定任何已解鎖的設定檔儲存區。
- 在入口網站的工作區選單中選擇另一個組織，會開啟一個綁定目標組織的新工作階段，並結束舊的工作階段。以社群帳戶開始的工作階段以同樣方式切換。來自組織單一登入的工作階段無法切換；要求使用自己登入方式的組織會回應 403 `SSO_REQUIRED` 並附上其登入 URL。
- 被伺服器撤銷的工作階段會回應 401 `SESSION_REBIND`。在此綁定機制出現之前建立的工作階段，需要重新登入一次。

CLI 會將這些回應轉成淺顯的訊息。出現後，以 `rdc auth login` 重新登入，或使用訊息中的登入 URL，然後重新執行指令。

## 組織的單一登入

在 Rediacc 雲端上，組織可透過自有的 OpenID Connect 提供者讓人員登入。Professional 以上的方案包含單一登入。

1. 擁有者或管理員在入口網站中開啟**單一登入**，輸入提供者的簽發者、用戶端 ID 與用戶端密鑰。
2. 同一頁面上的登入網址名稱決定人員登入的位址：`/account/login/<name>`。

此頁面也可透過 TXT 記錄驗證組織的網域。Business 以上方案提供的 SCIM，可讓身分識別提供者新增與移除成員。其權杖須透過 API 建立，因為入口網站尚無管理權杖的頁面。

## 自架伺服器上的 SAML 與 LDAP

[自架伺服器](/zh-Hant/docs/on-premise)可透過公司自有的 SAML 提供者或 LDAP 目錄讓人員登入。Rediacc 雲端兩者都不提供，自架伺服器則不提供社群帳戶登入。Professional 以上的方案包含單一登入。

伺服器從環境變數讀取兩者的設定。若只設定了部分必要變數，伺服器不會啟動，記錄檔會指出缺少哪些。`rdc server install` 產生的 compose 檔案不會傳遞這些變數，因此每個用到的變數都要加到其 `web` 服務的 `environment` 清單中。

**SAML** 需要 `SAML_IDP_ENTITY_ID`、`SAML_IDP_SSO_URL`、`SAML_IDP_CERT` 和 `PUBLIC_SITE_URL`。登入頁面隨後會顯示一個前往提供者的按鈕。提供者端使用下列值設定：

| 提供者端的設定 | 值 |
|---|---|
| Entity ID（audience） | `https://<server>/account/api/v1/auth/saml` |
| 回應網址（ACS URL） | `https://<server>/account/api/v1/auth/saml/acs` |
| 簽章 | 須簽署宣告（assertion），而非只簽署回應 |
| Name ID | 持續性（persistent）。電子郵件地址或暫時性（transient）ID 會被拒絕。 |
| 屬性 | 電子郵件地址，使用 `email` 或 `mail` |

**LDAP** 需要 `LDAP_URL`、`LDAP_BIND_DN`、`LDAP_BIND_PASSWORD` 和 `LDAP_BASE_DN`。連線一律加密：`ldaps://`，或搭配 `LDAP_START_TLS=true` 的 `ldap://`。`LDAP_CA_CERT` 指定私有憑證授權單位，`LDAP_USER_FILTER` 取代搜尋篩選條件。其中必須包含 `{username}`，否則伺服器不會啟動。登入方式是送出請求：帶有 `username` 和 `password` 的 `POST /account/api/v1/auth/ldap/login`。登入頁面沒有對應的表單。

兩者的規則相同：

- 只有伺服器所屬組織的成員能登入，因此新人員須先受邀。
- 首次登入時，以提供者或目錄中的電子郵件地址比對成員。必須確保人員無法在該處自行變更此地址。
- 之後的登入依永久 ID 辨識，因此新的姓名或電子郵件地址不會有任何影響。
- 工作階段在登入 12 小時後結束，且適用[認證資訊鎖定](/zh-Hant/docs/single-sign-on#the-credential-lock)。

## 身分僅屬於一台伺服器

自架伺服器在第一次 SAML 或 LDAP 登入時為自己產生一個 ID，在該處連結的每個身分都帶有此 ID。來自 Rediacc 雲端的身分永遠無法讓任何人登入自架伺服器，反之亦然，即使兩者使用同一個身分識別提供者。同時使用兩者的人擁有兩個各自獨立的帳戶。
