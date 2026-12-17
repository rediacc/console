---
title: "インストール"
description: "Linux、macOS、Windowsで、rdc CLIをインストール、更新、ロールバックします。"
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: ja
sourceHash: "0ec3bc74ac89589d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# インストール

手動でインストールするのは`rdc`だけで、ワークステーションで動作します。サーバー上のRediaccエージェントは、`rdc machine setup`によってインストールされます。以下のインストール方法から1つを選び、`rdc --version`で確認します。

## インストールスクリプト

LinuxとmacOS：

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

バイナリは`$HOME/.local/bin`に配置されます。ディレクトリがない場合は、シェルのプロファイルでそのディレクトリを`PATH`に追加します。

Windows PowerShell：

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

バイナリは`%LOCALAPPDATA%\rediacc\bin`に配置され、インストーラーが`PATH`への追加を提案します。

## パッケージマネージャー

すべてのリポジトリは、`releases.rediacc.com/<format>/<channel>/`にあります。edgeチャンネルを使うには、`stable`を`edge`に置き換えます。

**APT（Debian、Ubuntu）**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF（Fedora、RHEL互換）**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper（openSUSE Leap 16.0以降）**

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

**npm**には、Node.js 24.15以降が必要です。

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

これらのパッケージマネージャーがインストールするのは、CLIだけです。サーバーとして使えるオペレーティングシステムは、[要件](/ja/docs/requirements)に一覧があります。Rocky LinuxとAlma Linux 10は、CLIは動作しますが、サーバーとしては使えません。

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

タグ：`:stable`（`:latest`も同じ）、`:edge`、変更されないバージョン固定用の`:<version>`。

## 更新とロールバック

| 作業 | コマンド |
|------|---------|
| 更新 | `rdc update` |
| インストールせずに確認 | `rdc update --check-only` |
| バージョン、チャンネル、状態を表示 | `rdc update --status` |
| 前のバージョンに戻す | `rdc update --rollback` |

## リリースチャンネル

`stable`は、`edge`で7日間運用された後にリリースを受け取り、`edge`は、mainへのすべてのマージを受け取ります。プレビュービルドは、`pr-N`チャンネルを使います。チャンネルは、インストールスクリプト、パッケージリポジトリ、Dockerタグ、`rdc update`のすべてに適用されます。それぞれの特徴は、[リリースチャンネル](/ja/docs/release-channels)を参照してください。

インストールスクリプトは、既定で`edge`を使うか、既存のconfigに保存されているチャンネルを使います。別のチャンネルを選ぶには、スクリプトを実行するシェルで変数を設定します。

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

プルリクエストのプレビューサイトからインストールしたCLIは、そのプレビュー用に自動的に設定されます。更新とアカウントコマンドは、`pr-N`チャンネルとサーバーに従います。

## リモートバイナリの更新

デプロイ、バックアップ、`rdc machine setup`のように、マシンを変更するコマンドは、先に対応するRediaccエージェントをそのマシンにインストールします。更新でトラフィックが中断されることはありません。ルートは最後の設定で提供され続け、既存の接続には影響がなく、アプリケーションのコンテナーにも触れません。読み取り専用のコマンドは、エージェントを置き換えることがなく、バージョンが異なる場合は警告を表示します。

更新後のプロキシのルート更新を省くには、`--skip-router-restart`または`REDIACC_SKIP_ROUTER_RESTART=1`を使います。

## 関連ページ

- [要件](/ja/docs/requirements)
- [クイックスタート](/ja/docs/quick-start)
- [リリースチャンネル](/ja/docs/release-channels)
- [ツール](/ja/docs/tools)
