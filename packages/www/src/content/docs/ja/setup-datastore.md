---
title: "データストア"
description: "暗号化されたリポジトリを保持するストレージプールの、サイズ、拡張、バックエンドの選択。"
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: ja
sourceHash: "4cd236f99d33782f"
sourceCommit: "ace8d4b65dfd619432e7200bc818f2004a197811"
---

# データストア

データストアは、マシンの暗号化されたリポジトリを保持する、マシン上のストレージプールです。`rdc machine setup`は、既定でサーバー自身のディスク上にローカルのデータストアを作成します。このバックエンドは、ほぼすべての単一マシンのデプロイに適しており、サーバー以外には何も必要としません。

## データストアのサイズを決める

`rdc machine setup`の`--datastore-size`は、利用可能なディスクの割合（既定は`95%`）、または`50G`や`1T`などの絶対サイズを受け付けます。リポジトリのサイズは、`repo create`の時点で別に設定され、稼働中に拡張できるため、過剰にプロビジョニングする必要はありません。

マシンの空き容量を確認します。

```bash
rdc machine status server-1 --system
```

## データストアを拡張する

追加のローカルデータストア、つまり`rdc datastore list`が表示するデータストアは、オフラインでサイズを変更します。中のリポジトリを停止し、データストアを切り離して、サイズを変更してから、もう一度接続します。

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

サイズ変更が中断された場合は、同じコマンドをもう一度実行します。残りの処理が完了します。

Ceph上のデータストアは拡張のみが可能で、接続したままの状態で拡張します。そのデータストアを保持しているマシンで、次を実行します。

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

`rdc machine setup`が作成するデータストアは、この一覧には含まれません。使用中のまま、マシン上で直接拡張します。

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

データストア内のリポジトリのボリュームは、`rdc repo expand`（稼働中）または`rdc repo resize`（停止中）で、別に拡張します。

## 共有ストレージにCephを使う

共有またはスケールアウトのストレージには、代わりに外部のCephクラスターにデータストアを作成します。データストアはCephのブロックイメージ（RBD）上に置かれ、マシン間で移動でき、その上でのフォークもローカルのデータストアと同じくらい高速です。

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| オプション | 説明 |
|--------|-------------|
| `--backend <type>` | `local`（マシン自身のディスク上で、マシンにとどまる）または`rbd`（Ceph、マシン間で移動可能） |
| `--pool <name>` | Cephのプール。既定は`rbd`です |
| `--image <name>` | RBDのイメージ名。既定は、データストア名です |
| `--cluster <name>` | データストアをKubernetesクラスターに結び付けます。その場合、Kubernetesのリポジトリだけを保持します |

configに保存されるのは、プールとイメージの名前だけです。Cephのキーリングは、マシンにとどまります。

## 名前付きのデータストアにリポジトリを作成する

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## データストアを移動または廃止する

| 作業 | コマンド |
|------|---------|
| 状態を表示する | `rdc datastore status <datastore>` |
| 別のマシンに接続する | `rdc datastore attach <datastore> --to <machine>` |
| 失われたマシンから引き継ぐ | `rdc datastore attach <datastore> --to <machine> --force` |
| マシンから切り離す | `rdc datastore detach <datastore>` |
| データストアをフォークする | `rdc datastore fork <datastore> --tag <tag>` |
| 削除する | `rdc datastore delete <datastore>` |

Ceph上のデータストアは、一度に1台のマシンだけに属します。`--force`は以前のマシンを締め出し、そのマシンは復帰してもデータストアに触れません。先に`rdc machine setup <machine>`で、データストアを使うすべてのマシンを更新し、一度再起動してください。古いバージョンはデータストアの所有者を認識できず、すべてのデータストアに1つのCeph接続を使うため、1つから締め出すとほかのデータストアも止まります。各マシンの Ceph キーには `mon 'profile rbd'` と `osd 'profile rbd pool=<pool>'` の権限が必要です。権限がこれより狭いと、データストアは再起動後に切り離されたままになり、`--force` は拒否されます。

## 関連ページ

- [マシンのセットアップ](/ja/docs/setup)：3つのコマンドで始める手順
- [アーキテクチャ](/ja/docs/architecture)：2つのバックエンドの比較
- [Kubernetes](/ja/docs/kubernetes)：クラスターと永続ボリューム
- [リポジトリ](/ja/docs/repositories)：リポジトリの作成とサイズ変更
