---
title: "疑難排解：發行版"
description: "修復支援的伺服器作業系統上的 SELinux 與 AppArmor 拒絕存取、套件管理工具錯誤，以及缺少核心模組的問題。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: zh-Hant
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 疑難排解：發行版

支援的伺服器作業系統為 Ubuntu 24.04、Debian 13、Fedora 43、openSUSE Leap 16.0 與 Oracle Linux 10（[系統需求](/zh-Hant/docs/requirements)）。它們的安全政策與套件管理工具不同。多數環境不需調整即可運作；下列情況為例外。

## SELinux 拒絕存取

Fedora 43 與 Oracle Linux 10 以強制模式執行 SELinux。建置時不會安裝任何自訂政策。當建置因存取遭拒而失敗時，在稽核紀錄中找出原因：

```bash
sudo ausearch -m AVC -ts recent | head -40
```

如果拒絕訊息指出某個檔案路徑，請用 `restorecon -v /path` 重新標記，而不是停用 SELinux。若要暫時確認問題是否出在 SELinux，請執行 `sudo setenforce 0`，待重新標記生效後再執行 `sudo setenforce 1`。

## AppArmor 拒絕存取

Ubuntu 24.04 與 openSUSE Leap 16.0 執行 AppArmor。容器被封鎖時，尋找拒絕訊息：

```bash
dmesg | grep -i apparmor
sudo aa-status
```

遭 AppArmor 設定檔封鎖的服務，可以在其 compose 檔案中寫明 `security_opt: [apparmor=unconfined]`。如此一來，它會在沒有這層保護的情況下執行，因此只有在別無他法時才這麼做。請參閱 [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)。

## 套件管理工具錯誤

| 作業系統 | 錯誤 | 修復方法 |
|---|---|---|
| Ubuntu、Debian | `File has unexpected size ... Mirror sync in progress?` | 某個快取暫時落後。約 15 秒後重試 `apt-get update` |
| Fedora、Oracle Linux | `nothing provides rediacc-cli` | 套件庫中繼資料過時。執行 `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | 執行一次 `sudo zypper refresh rediacc` |

## 缺少核心模組

在 RHEL 10、Rocky Linux 10 與 AlmaLinux 10 上，`rdc machine setup` 會停止，並顯示包含 `failed to load` 與 `module` 的訊息。缺少 Rediacc 儲存功能所需的某個核心模組。

RHEL 10 原廠核心未附此模組，這是發行版的決定，不是 Rediacc 的問題。請改用 Oracle Linux 10：其預設的 Unbreakable Enterprise Kernel 包含此模組。請參閱[系統需求](/zh-Hant/docs/requirements)。

## 相關內容

- [疑難排解](/zh-Hant/docs/troubleshooting)
- [系統需求](/zh-Hant/docs/requirements)
