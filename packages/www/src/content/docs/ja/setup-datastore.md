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
sourceHash: "8b5c69a747065ee2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

`rdc datastore list`が表示する、データストアの名前を指定して、オンラインでサイズを変更します。

```bash
rdc datastore resize ds-server-1 --size 200G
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
| マシンから切り離す | `rdc datastore detach <datastore>` |
| データストアをフォークする | `rdc datastore fork <datastore> --tag <tag>` |
| 削除する | `rdc datastore delete <datastore>` |

## 関連ページ

- [マシンのセットアップ](/ja/docs/setup)：3つのコマンドで始める手順
- [アーキテクチャ](/ja/docs/architecture)：2つのバックエンドの比較
- [Kubernetes](/ja/docs/kubernetes)：クラスターと永続ボリューム
- [リポジトリ](/ja/docs/repositories)：リポジトリの作成とサイズ変更
