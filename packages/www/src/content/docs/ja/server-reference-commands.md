---
title: "サーバーリファレンス：コマンド"
description: "サーバーのリポジトリ、compose、デーモン、プロキシ、ステータス、チェックポイント、メンテナンスを扱うrdcコマンドと、サーバー上で直接実行する少数のコマンド。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ja
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# サーバーリファレンス：コマンド

サーバーでのすべての作業には、ワークステーションから実行できる`rdc`コマンドがあり、認証情報の処理とマシンの解決を行ってくれます。一部のコマンドは、Rediaccfileの中や、`rdc term connect`で開いたrootシェルの中など、サーバー上で直接実行します。どのコマンドも、`--help`を付けて実行するとすべてのフラグを確認できます。ワークフローについては、[サーバーリファレンス](/ja/docs/server-reference)を参照してください。

## リポジトリ

| 作業 | コマンド |
|---|---|
| 一覧表示 | `rdc repo list -m server-1` |
| 詳細 | `rdc repo status my-app` |
| 作成 | `rdc repo create my-app -m server-1 --size 2G` |
| 起動（マウントして、`up()`） | `rdc repo up my-app` |
| 停止（`down()`） | `rdc repo down my-app` |
| フォーク（サイズに関係なく数秒で準備完了） | `rdc repo fork my-app --tag {tag}` |
| 稼働中に拡張 | `rdc repo expand my-app --size 4G` |
| すべてのデータごと削除 | `rdc repo delete my-app` |

## ComposeとDocker

Rediaccfileの中では、`up()`と`down()`が、サーバー上のRediaccエージェントのコマンドである`renet compose`でサービスを起動、停止します。

```bash
renet compose -- up -d
renet compose -- down
```

ワークステーションからは、`rdc`でログを読み、コンテナー内でコマンドを実行します。

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

composeは、`docker-compose.yml`があるディレクトリから実行します。

## ステータス

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## デーモン

各リポジトリには独自のDockerデーモンがあり、リポジトリと一緒に起動、停止します。

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## プロキシ

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

サーバー上では、`sudo renet proxy status`、`sudo renet proxy routes`、`sudo renet proxy health`が、プロキシ、そのルート、ルートの正常性を報告します。ルートは、コンテナーのラベルから取得されます。[ネットワーク](/ja/docs/networking)を参照してください。

## チェックポイント

チェックポイントは実行中のコンテナーの状態を保存し、フォークやリストアがその時点から処理を再開できるようにします。フォーク時に取得するには、次のようにします。

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

フォークは、最初の`rdc repo up`で保存されたプロセスを再開します。メモリイメージが復元されるのは、取得してからディスク上で何も実行されていない場合に限られます。それ以外の場合、アプリはディスクから起動し、rdcがその旨を表示します。[ライブマイグレーションのルール](/ja/docs/rules-of-rediacc-criu)を参照してください。

## バックアップ

`rdc backup snapshot`と`rdc repo push`または`rdc repo pull`を使ってください。認証情報とマシンの解決はこれらが管理します。[バックアップとリストア](/ja/docs/backup-restore)を参照してください。

## メンテナンス

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## ファイルシステムのサンドボックス

`rdc term connect my-app`や`rdc vscode connect my-app`でリポジトリに開いたシェルセッションは、そのリポジトリのファイルだけにアクセスが制限されます。この制限はサーバーが適用するため、設定は不要です。

## Hub

`renet hub`は、サーバー上にユーザーごとの環境をインストールして管理します。[Hub](/ja/docs/hub)を参照してください。

## 関連ページ

- [サーバーリファレンス](/ja/docs/server-reference)
- [サーバーリファレンス：ストレージ](/ja/docs/server-reference-storage)
- [CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)
