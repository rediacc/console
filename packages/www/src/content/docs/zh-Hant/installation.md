---
title: "安裝"
description: "在 Linux、macOS 與 Windows 上安裝、更新及回復 rdc CLI。"
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: zh-Hant
sourceHash: "9f70969f6bd1600f"
---

# 安裝

您只需要手動安裝 `rdc` 這一個工具，它在工作站上執行。伺服器上的 Rediacc 代理程式由 `rdc machine setup` 安裝。請從下列安裝方式中選擇一種，再用 `rdc --version` 確認安裝成功。

## 安裝指令稿

Linux 與 macOS：

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

二進位檔會放在 `$HOME/.local/bin`。如果 `PATH` 中沒有該目錄，請在 shell 設定檔中加入。

Windows PowerShell：

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

二進位檔會放在 `%LOCALAPPDATA%\rediacc\bin`，安裝程式會詢問是否將它加入 `PATH`。

## 套件管理工具

所有套件庫都位於 `releases.rediacc.com/<format>/<channel>/` 之下。若要使用 edge 通道，請將 `stable` 換成 `edge`。

**APT（Debian、Ubuntu）**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF（Fedora、RHEL 相容版本）**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper（openSUSE Leap 16.0+）**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK（Alpine）**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman（Arch）**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** 需要 Node.js 24.15 或更新版本：

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

這些套件管理工具只安裝 CLI。可作為伺服器的作業系統列於[系統需求](/zh-Hant/docs/requirements)；Rocky 與 Alma 10 可執行 CLI，但不能作為伺服器。

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

標籤：`:stable`（亦即 `:latest`）、`:edge`，以及用於固定版本、內容不會變動的 `:<version>`。

## 更新與回復舊版

| 工作 | 指令 |
|------|---------|
| 更新 | `rdc update` |
| 只檢查、不安裝 | `rdc update --check-only` |
| 顯示版本、通道與狀態 | `rdc update --status` |
| 回到上一個版本 | `rdc update --rollback` |

## 發行通道

版本在 `edge` 上滿七天後才會進入 `stable`；`edge` 則收到每一次併入 main 的變更。預覽版本使用 `pr-N` 通道。通道同樣適用於安裝指令稿、套件庫、Docker 標籤與 `rdc update`。各通道的取捨請參閱[發行通道](/zh-Hant/docs/release-channels)。

安裝指令稿預設使用 `edge`；若現有設定檔中已儲存通道，則沿用該通道。要選擇其他通道，請在執行指令稿的 shell 上設定變數：

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

從 pull request 預覽網站安裝的 CLI 會自動設定為使用該預覽版本：更新與帳戶指令都使用 `pr-N` 通道與伺服器。

## 遠端二進位檔更新

會變更機器的指令（例如部署、備份與 `rdc machine setup`）會先在機器上安裝版本相符的 Rediacc 代理程式。更新不會中斷流量：路由繼續依最後一次的設定提供服務，現有連線不受影響，應用程式容器也不會被更動。唯讀指令絕不替換代理程式，版本不同時只顯示警告。

若要在更新後略過代理伺服器的路由重新整理，請使用 `--skip-router-restart` 或 `REDIACC_SKIP_ROUTER_RESTART=1`。

## 使用資料

只有在使用者同意之後，`rdc` 才會傳送使用資料，例如執行了哪個指令、花了多少時間、是否失敗。它會在終端機上詢問一次，時機是執行 `rdc auth login` 或 `rdc config init` 期間。[遙測政策](/zh-Hant/telemetry-policy)列出了所有項目。您可以隨時變更答案：

| 工作 | 指令 |
|------|---------|
| 拒絕 | `rdc telemetry off` |
| 再次顯示問題並回答 | `rdc telemetry on` |
| 顯示開啟或關閉及原因 | `rdc telemetry status` |

這個答案適用於同一使用者帳戶的所有設定檔與所有 `rdc` 指令。答案只儲存在該裝置上，絕不同步。沒有回答或答案無法讀取時，一律視為拒絕：此時 `rdc` 不會為使用資料建立任何連線。指令稿、CI 工作或 AI 代理程式永遠不會被詢問，`rdc telemetry on` 也會拒絕它們。即使已同意，環境變數 `REDIACC_TELEMETRY_DISABLED=1` 與 `CI` 仍會讓使用資料保持關閉。

只有當組織擁有者在入口網站的組織設定中允許時，伺服器上的 Rediacc 代理程式才會傳送使用資料。由 `rdc` 啟動代理程式時，裝置上的答案也必須是同意。同一個設定頁面可以為組織的所有電腦關閉使用資料，也可以關閉代管主控台的統計資料。

裝置上的開關無法影響：

- 其他人、其他使用者帳戶與其他裝置。各自有自己的答案。
- 在代管主控台中或透過 Proxy 執行的指令。該處記錄的內容請參閱遙測政策。
- 已經在執行中的工作。機器上的工作沿用開始時的設定，執行中的指令仍可能傳送最後一份效能分析資料。

機器上的排程備份與其他計時器不透過 `rdc` 執行，也不傳送任何使用資料。

## 禁止提供的國家／地區

依歐盟法律，本軟體不得提供給俄羅斯、白俄羅斯與北韓。檢查依據的是當下網路位址所屬的國家／地區。它不會詢問任何人的國籍，也不會偵測 VPN 或 Tor。

| 地區 | 下載與更新 | 新帳戶 | 免費授權 | 付費訂單 |
|------|------|------|------|------|
| 俄羅斯、白俄羅斯、北韓 | 不可 | 不可 | 不可 | 不可 |
| 伊朗、敘利亞、古巴、烏克蘭被占領地區 | 可 | 可 | 可 | 不可 |

遭禁止的請求會收到 HTTP 狀態 451 與一段簡短說明。說明文件與公開原始碼在任何地方都可取得。

客戶前往俄羅斯、白俄羅斯或北韓旅行時：

- 執行中的應用程式照常運作。已安裝的授權在各自的到期日前持續有效，位於其他國家／地區的伺服器照常續期。
- 可以登入現有帳戶。
- `rdc update` 以及新授權或授權續期會遭拒絕，並顯示說明原因的訊息。

如果遭到誤擋（例如因為網路位址判定錯誤），請寫信至 contact@rediacc.com。

## 相關內容

- [系統需求](/zh-Hant/docs/requirements)
- [快速入門](/zh-Hant/docs/quick-start)
- [發行通道](/zh-Hant/docs/release-channels)
- [工具](/zh-Hant/docs/tools)
