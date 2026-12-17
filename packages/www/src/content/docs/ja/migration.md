---
title: "移行ガイド"
description: "既存のプロジェクトを、ファイル、Dockerサービス、データベースごと、暗号化されたRediaccのリポジトリに移します。"
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: ja
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 移行ガイド

従来のサーバーや開発マシンにある既存のプロジェクトは、6つの手順で暗号化されたリポジトリに移せます。リポジトリを作成し、ファイルをアップロードし、所有者を修正し、Rediaccfileを追加し、composeファイルを調整して、サービスを起動します。前提条件は、インストール済みの[rdc CLI](/ja/docs/installation)と、[マシンのセットアップ](/ja/docs/setup)を終えたマシンです。

## 1. リポジトリを作成する

プロジェクトに加えて、Dockerイメージとコンテナーのデータを収められるサイズにします。

```bash
rdc repo create my-project -m server-1 --size 20G
```

停止中のリポジトリは`rdc repo resize`で、稼働中のリポジトリは`rdc repo expand`で、サイズを拡大できます。

## 2. ファイルをアップロードする

サービスを起動せずにリポジトリをマウントし、転送内容をプレビューしてから、アップロードします。

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

その後の同期で、ローカルのディレクトリと完全に一致させたい場合は、`--mirror`を追加します。ローカルにないリモートのファイルは削除されるため、先に`--dry-run`で実行してください。そのほかのオプションは、[ツール](/ja/docs/tools)にあります。

## 3. ファイルの所有者を修正する

アップロードされたファイルには、ローカルユーザーの所有権が付いています。リポジトリのファイルは、VS Code、ターミナル、ツールのすべてが同じアクセス権を持つよう、1つの共通の所有者を持ちます。次のコマンドでそれを適用します。

```bash
rdc repo admin ownership my-project
```

Dockerコンテナーが存在する場合、コマンドはその書き込み可能なデータディレクトリを検出してスキップします。MariaDBやNextcloudなどのサービスが、自身のユーザーで自分のファイルを所有しているためです。

- アップロードの後に実行します。
- データディレクトリを除外したい場合は、最初の`repo up`の後で、もう一度実行します。コンテナーが一度も動いていない間は、何も除外されず、コンテナーは初回の起動時にデータを作り直します。
- `--uid <uid>`で、従来のファイルに別の所有者を選べます。新しいリポジトリでは、既定のままにしてください。

## 4. Rediaccfileを追加する

プロジェクトのルートにある`Rediaccfile`は、サービスの起動と停止の方法を定義します。

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`docker compose`や`sudo docker`ではなく、必ず`renet compose --`を使ってください。このラッパーは、リポジトリが前提とするホストネットワーキング、サービスごとのアドレス、サービスディスカバリーを追加します。素の`docker compose`は、検証で拒否されます。また、`sudo`は`DOCKER_HOST`を落としてしまうため、コンテナーがシステムのデーモンに送られます。ライフサイクルの詳細は、[サービス](/ja/docs/services)にあります。

## 5. composeファイルを調整する

`ports:`のマッピングと`network_mode`を削除し、サービスを名前で接続します。詳細と、変更前後の例は、[Composeファイルの移行](/ja/docs/migration-compose)にあります。

## 6. サービスを起動する

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up`は、リポジトリをマウントし、そのDockerデーモンを起動して、Rediaccfileの`up()`を実行します。サーバーの再起動後にサービスを自動で起動するには、`rdc repo admin autostart enable my-project`を実行します。サーバーにキーが保存されるため、root権限を持つ人なら誰でもリポジトリをマウントできます。[サービス](/ja/docs/services-autostart)を参照してください。

## データベースと依存関係

WordPressとMariaDB、APIとRedisのように、データベースを持つプロジェクトでは、ファイルをアップロードし、`repo up`を実行してコンテナーにデータディレクトリを作成させてから、所有者の修正を実行します。`node_modules`はアップロードせず、`up()`の中で依存関係をインストールしてください。

## トラブルシューティング

| 症状 | 対処 |
|---------|-----|
| アップロード後にPermission deniedになる | `rdc repo admin ownership my-project`を実行します |
| 所有者の修正後に、コンテナーが動かなくなった | `rdc repo down`で停止し、そのコンテナーのデータディレクトリを削除して、`rdc repo up`を実行します。コンテナーが作り直します |
| コンテナーが起動しない | `rdc repo logs my-project -c <container>`を読み、サービスが`renet compose`で起動されたことを確認します |

## 関連ページ

- [Composeファイルの移行](/ja/docs/migration-compose)
- [サービス](/ja/docs/services)
- [Rediaccのルール](/ja/docs/rules-of-rediacc)
- [バックアップとリストア](/ja/docs/backup-restore)
