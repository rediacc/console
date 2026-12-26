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
sourceHash: "9f70969f6bd1600f"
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

## 利用データ

`rdc`は、実行したコマンド、所要時間、失敗したかどうかなどの利用データを、人が「はい」と答えた後にのみ送信します。質問は、`rdc auth login`または`rdc config init`の際に、ターミナルで一度だけ表示されます。すべての項目は[テレメトリポリシー](/ja/telemetry-policy)に記載されています。回答はいつでも変更できます。

| 作業 | コマンド |
|------|---------|
| 「いいえ」と答える | `rdc telemetry off` |
| 質問をもう一度表示して回答する | `rdc telemetry on` |
| オンかオフかとその理由を表示する | `rdc telemetry status` |

回答は、同じユーザーアカウントのすべての設定ファイルとすべての`rdc`コマンドに適用されます。デバイスにのみ保存され、同期されることはありません。回答がない場合や読み取れない場合は「いいえ」とみなされ、`rdc`は利用データのための接続を開きません。スクリプト、CIジョブ、AIエージェントに質問することはなく、`rdc telemetry on`もこれらを拒否します。環境変数`REDIACC_TELEMETRY_DISABLED=1`と`CI`は、「はい」と答えた後も利用データをオフに保ちます。

サーバー上のRediaccエージェントが利用データを送信するのは、組織の所有者がポータルの組織設定で許可した場合に限られます。`rdc`がエージェントを起動する場合は、デバイスでの回答も「はい」である必要があります。同じページで、組織のすべてのコンピューターの利用データと、ホスト型コンソールの統計をオフにできます。

デバイスのスイッチが及ばないもの:

- ほかの人、ほかのユーザーアカウント、ほかのデバイス。それぞれに独自の回答があります。
- ホスト型コンソールまたはプロキシ経由で実行されるコマンド。そこで記録される内容はテレメトリポリシーに記載されています。
- すでに実行中の処理。マシン上のジョブは開始時の設定のまま動作し、実行中のコマンドは最後のパフォーマンスプロファイルを送信することがあります。

マシン上のスケジュールバックアップやその他のタイマーは`rdc`なしで動作し、利用データを送信しません。

## 対象外の国

欧州連合法により、ロシア、ベラルーシ、北朝鮮ではこのソフトウェアを提供できません。その時点のネットワークアドレスの国を確認します。国籍を尋ねることはなく、VPNやTorを探すこともありません。

| 地域 | ダウンロードとアップデート | 新規アカウント | 無料ライセンス | 有料注文 |
|------|------|------|------|------|
| ロシア、ベラルーシ、北朝鮮 | 不可 | 不可 | 不可 | 不可 |
| イラン、シリア、キューバ、ウクライナの被占領地域 | 可 | 可 | 可 | 不可 |

提供できない場合は、HTTPステータス451と短い文章を返します。ドキュメントと公開ソースコードはどこからでも利用できます。

ロシア、ベラルーシ、北朝鮮へ渡航する顧客の場合:

- 実行中のアプリは引き続き動作します。インストール済みのライセンスはそれぞれの終了日まで有効で、他の国にあるサーバーは通常どおりライセンスを更新します。
- 既存のアカウントにはサインインできます。
- `rdc update`と、ライセンスの新規発行または更新は、理由を示すメッセージとともに拒否されます。

ネットワークアドレスの誤りなどにより間違って拒否された場合は、contact@rediacc.com までご連絡ください。

## 関連ページ

- [要件](/ja/docs/requirements)
- [クイックスタート](/ja/docs/quick-start)
- [リリースチャンネル](/ja/docs/release-channels)
- [ツール](/ja/docs/tools)
