---
title: "安全規則"
description: "Rediacc 儲存庫的加密、認證資訊、沙箱與主機安全政策。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: zh-Hant
sourceHash: "35d07e89d15e1ca9"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 安全規則

儲存庫進行靜態加密，且彼此隔離。本頁彙整由此產生、會影響應用程式與操作人員的事項。

## 加密與認證資訊

- 標準儲存庫**強制加密**，每個儲存庫都有自己的金鑰。
- **認證資訊存放在 CLI 設定檔中**，預設設定檔為 `~/.config/rediacc/rediacc.json`。遺失設定檔就無法再存取加密磁碟區，因此請備份。
- **切勿將認證資訊提交到版本控制。** 請使用 `env_file`、各儲存庫機密（請參閱[儲存庫機密](/zh-Hant/docs/repositories-secrets)），以及在 `up()` 中產生的機密。
- **隔離。** 每個儲存庫的 Docker 常駐程式、網路與儲存空間，都與機器上其他儲存庫分開。

## 沙箱

AI 代理程式預設以僅限分叉模式工作。每個儲存庫有自己的 SSH 金鑰，每次連線都在沙箱中：無法讀取其他儲存庫，家目錄的寫入內容依儲存庫分開，並由核心強制執行這道邊界。

在沙箱中執行 `sudo` 會失敗，並顯示 `no new privileges flag is set`。這是刻意的設計：沙箱禁止提升權限，而儲存庫擁有者在儲存庫內部已經擁有所需的一切權限。需要特權的主機工作，請在沙箱外執行，或在透過 `rdc repo up` 部署的 Rediaccfile 的 `up()` 中執行。

## 主機安全政策

`rdc machine setup` 不會安裝自訂的 SELinux 政策或 AppArmor 設定檔。在所有支援的作業系統上，容器都在主機的預設政策下執行。若主機在容器層需要更嚴格的限制，必須在部署前自行設定。

| 作業系統 | 預設政策 |
|----|----------------|
| Ubuntu 24.04、openSUSE Leap 16.0 | AppArmor，使用標準 Docker 容器設定檔 |
| Fedora 43、Oracle Linux 10 | SELinux 強制模式，標準容器情境；無額外政策 |
| Debian 13 | AppArmor 可用，但並非在所有受控範圍都強制執行；Docker 設定檔仍然適用 |

只有當服務的 compose 檔案寫明 `security_opt: [apparmor=unconfined]` 時，該服務才會脫離 AppArmor 設定檔。如果建置因 SELinux 拒絕而失敗，請參閱[疑難排解](/zh-Hant/docs/troubleshooting)。

## 相關內容

- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [系統需求](/zh-Hant/docs/requirements)
- [安全模型](/zh-Hant/docs/security-model)
