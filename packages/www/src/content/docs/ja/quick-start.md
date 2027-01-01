---
title: "クイックスタート"
description: "rdcをインストールし、サーバーを追加して、暗号化されたリポジトリでコンテナーサービスを実行します。"
category: "Guides"
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: ja
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# クイックスタート

Rediaccは、お客様が所有するサーバー上で、暗号化された分離されたコンテナー環境を動かします。リポジトリは、ディスク上の1つの暗号化されたファイルで、マウントすると、独自のDockerデーモンとアプリのデータを持つフォルダーになります。このページでは、新しいワークステーションから、動作しているサービスと、そのフォークまでを説明します。

関わるツールは2つです。`rdc`は、ワークステーション上のCLIです。Rediaccエージェントはサーバー上で動作し、`rdc machine setup`によってインストールされるため、サーバーに手作業で何かをインストールする必要はありません。

## CLIをインストールする

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor`は、ツールチェーンとSSHキーを確認します。Windows、パッケージマネージャー、Dockerは、[インストール](/ja/docs/installation)で説明しています。サーバーの要件は、[要件](/ja/docs/requirements)にあります。

## rdcにSSHキーを渡す

サーバーは、ワークステーションの公開鍵を信頼している必要があります。

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## サーバーを追加してセットアップする

アカウントがある場合は、サーバーを追加する前に、`rdc auth login`を実行してから[`rdc vault enable`](/ja/docs/config-storage-sync)を実行します。これで、このコンピューターのサーバーとアプリがアカウントポータルに一覧表示されます。

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

セットアップは、ホストキーをスキャンし、Rediaccエージェントをインストールして、暗号化されたデータストアを作成します。オプションは、[マシンのセットアップ](/ja/docs/setup)にあります。

## リポジトリを作成して起動する

1. 2 GBのリポジトリを作成します。マウントされ、そのDockerデーモンが起動します。

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. テンプレートを一覧表示し、1つを適用します。何かを起動する前に、リポジトリには`docker-compose.yml`と`Rediaccfile`が必要です。

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. サービスを起動し、状態を確認します。

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up`は、必要に応じて、リポジトリをマウントします。

## リポジトリの中で作業する

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Codeとターミナルは、リポジトリのサンドボックスの中で開き、`docker ps`には、そのリポジトリのコンテナーだけが表示されます。トンネルは、コンテナーのポートを`localhost`に転送します。ファイル転送とそのほかのオプションは、[ツール](/ja/docs/tools)にあります。

## リポジトリをフォークする

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

フォークは、変更されていないデータを元のリポジトリと共有する分離されたコピーで、リポジトリの大きさにかかわらず、数秒で準備できます。移行やアップグレードを安全にテストできる場所です。フォークを削除しても、元のリポジトリには影響しません。

## バックアップと移動

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

スナップショットはチャンクストアに保存され、アカウントサーバーと、ライセンスのあるリポジトリが必要です。`repo push`は、リポジトリを別のマシンにコピーします。スケジュール、保持期間、リストアは、[バックアップとリストア](/ja/docs/backup-restore)を参照してください。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)：リサイズ、フォーク、昇格
- [サービス](/ja/docs/services)：Rediaccfile
- [ネットワーク](/ja/docs/networking)：ドメインとTLS
- [アーキテクチャ](/ja/docs/architecture)：分離のモデル
- [移行ガイド](/ja/docs/migration)：既存のプロジェクトを持ち込む
- [Rediaccのルール](/ja/docs/rules-of-rediacc)：初めての本番デプロイの前に
- [トラブルシューティング](/ja/docs/troubleshooting)
