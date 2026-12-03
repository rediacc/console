---
title: "サーバーリファレンス：コマンド"
description: "サーバー上の、リポジトリ、compose、デーモン、プロキシ、ステータス、チェックポイント、メンテナンスのためのrenetコマンド。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ja
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# サーバーリファレンス：コマンド

`renet`は、サーバー側のバイナリで、root（`sudo`）が必要です。ほとんどの作業には、認証情報とマシンの解決を処理する`rdc`の同等のコマンドがあり、ワークステーションからはそちらが推奨されます。すべてのフラグは、`renet <command> --help`で確認できます。構成とワークフローについては、[サーバーリファレンス](/ja/docs/server-reference)を参照してください。

## リポジトリ

| 作業 | コマンド |
|---|---|
| 一覧表示 | `renet repository list` |
| 詳細 | `renet repository status --name {uuid}` |
| 作成 | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| 起動（マウントして、`up()`） | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| 停止（`down()`） | `renet repository down --name {uuid} --network-id {id}` |
| フォーク（瞬時、コピーオンライト） | `renet repository fork --name {uuid} --tag {tag}` |
| 稼働中に拡張 | `renet repository expand --name {uuid} --size 4G` |
| すべてのデータごと削除 | `renet repository delete --name {uuid} --network-id {id}` |

## ComposeとDocker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

composeは、`docker-compose.yml`があるディレクトリから実行します。

## ステータス

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## デーモン

各リポジトリには、独自のDockerデーモンがあります。

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## プロキシ

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

ルートは、コンテナーのラベルから取得されます。[ネットワーク](/ja/docs/networking)を参照してください。

## チェックポイント

チェックポイントは、実行中のコンテナーの状態（CRIU）を保存します。

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## バックアップ

`renet backup`のコマンドの代わりに、`rdc backup snapshot`と`rdc repo push`または`rdc repo pull`を使ってください。認証情報とマシンの解決を管理してくれるためです。[バックアップとリストア](/ja/docs/backup-restore)を参照してください。

## メンテナンス

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## ファイルシステムのサンドボックス

リポジトリへのSSHセッションは、Landlockのファイルシステムサンドボックス内で実行されます。`renet sandbox-exec --detect`は、カーネルが対応しているかどうかを報告します。

## Hub

`renet hub`は、ユーザーごとの環境をインストールして管理します。[Hub](/ja/docs/hub)を参照してください。

## 関連ページ

- [サーバーリファレンス](/ja/docs/server-reference)
- [サーバーリファレンス：ストレージ](/ja/docs/server-reference-storage)
- [rdcとrenetの違い](/ja/docs/rdc-vs-renet)
