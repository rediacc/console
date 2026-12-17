---
title: "マシンのセットアップ"
description: "configを作成し、サーバーを登録して、暗号化されたリポジトリ用にプロビジョニングします。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: ja
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# マシンのセットアップ

マシンとは、リポジトリをホストするサーバーです。セットアップは、3つのコマンドで済みます。configを作成し、サーバーを登録し、プロビジョニングします。公開トラフィック、ストレージのバックエンド、クラウドのプロビジョニングは任意で、それぞれ専用のページで説明しています。

## configを作成する

configは、SSHの設定、マシン、リポジトリのマッピングを保持する、名前付きのファイルです。`~/.config/rediacc/<name>.json`に保存されます。既定のconfigは`rediacc.json`で、初回の利用時に自動的に作成されます。

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>`は、リモートマシン上のRediaccエージェントの場所を上書きします。後でキーを切り替えるには、`rdc config ssh set --key <path>`を実行します。

## マシンを追加する

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| オプション | 説明 |
|--------|-------------|
| `--ip <address>` | サーバーのIPアドレスまたはホスト名 |
| `--user <username>` | SSHユーザー。`sudo`権限が必要です |
| `--port <port>` | SSHポート。既定は`22`です |

このコマンドは、サーバーのSSHホストキーを取得します。サーバーを再インストールした後は、`rdc machine scan-keys server-1`で更新します。登録済みのマシンは、`rdc machine list`で一覧表示します。

## マシンをプロビジョニングする

```bash
rdc machine setup server-1
```

このコマンドは、対応するRediaccエージェント、Docker、containerd、ディスク暗号化ツールをインストールし、`rediacc`システムユーザーを作成して、暗号化されたリポジトリを保持するデータストアを準備します。再実行しても安全です。

| オプション | 説明 |
|--------|-------------|
| `--datastore-path <path>` | サーバー上のデータストアのディレクトリ。既定は`/mnt/rediacc`です |
| `--datastore-size <size>` | 割り当てるディスクの割合。既定は`95%`で、`50G`や`1T`も指定できます |
| `--offline` | エアギャップ環境のセットアップ：パッケージマネージャーを呼び出さないため、Dockerとそのツールが、すでにインストールされている必要があります |
| `--no-converge` | 古いランタイムレイアウトで動作しているリポジトリのデーモンの再起動を省略します |
| `--debug` | 詳細な出力 |

データストアのバックエンドとサイズ変更は、[データストア](/ja/docs/setup-datastore)にあります。

## 接続を確認する

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

最初のコマンドは、SSHで1つのコマンドを実行します。`rdc doctor`は、ローカルのツールチェーン、SSHキー、configを確認します。失敗については、[トラブルシューティング](/ja/docs/troubleshooting)で説明しています。

## インフラの設定

公開トラフィックを提供するマシンには、ベースドメイン、パブリックアドレス、TLSの連絡先が必要です。これらは、`rdc machine infra set`で設定し、`rdc machine infra push`でプッシュします。オプションとDNSの動作は、[公開トラフィックのセットアップ](/ja/docs/setup-infrastructure)にあります。

## 複数のconfig

環境ごとに1つのconfigを持ち、どのコマンドでも`--config`で選択します。

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current`は、有効なconfigを表示します。環境変数`REDIACC_CONFIG`は、シェル全体で1つを選択します。

## 関連ページ

- [データストア](/ja/docs/setup-datastore)：ローカルとCephのストレージ
- [公開トラフィックのセットアップ](/ja/docs/setup-infrastructure)：ドメイン、TLS、DNS
- [クラウドプロビジョニング](/ja/docs/setup-cloud-provisioning)：プロバイダーからサーバーを作成します
- [要件](/ja/docs/requirements)：対応するサーバーのオペレーティングシステム
- [リポジトリ](/ja/docs/repositories)：次の手順
