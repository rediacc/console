---
title: "Kubernetes"
description: "Dockerと同じリポジトリモデルでKubernetesを実行します。リポジトリはネームスペースで、稼働中のクラスターは、データごとフォークしたり移動したりできます。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: ja
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetesクラスターは、Dockerリポジトリと同じモデルに従います。クラスターはマシンの名前付きの集合で、リポジトリはその中のネームスペースであり、フォークはデータを瞬時にコピーします。稼働中のクラスターは、データも含めて、フォークしたり、短い切り替え時間で同じCephストレージ上の別のマシンに移動したりできます。ワークロードは移行先で再起動するため、ダウンタイムがゼロなのではなく、計測された切り替え時間があります。別のCephストレージ上のクラスターへの移動は実験的機能です。コマンドは対応していますが、最初から最後まで動作することはまだ実証されていません。

クラスターは、Rediaccがインストールして管理する[k3s](https://k3s.io/)で動作します。

## 概念

| 概念 | Dockerリポジトリ | Kubernetesリポジトリ |
|---|---|---|
| 実行環境 | 分離されたDockerデーモン | クラスター内のネームスペース |
| 環境変数 | `DOCKER_HOST` | `KUBECONFIG` |
| デプロイの手段 | Rediaccfile内の`renet compose` | `manifests/`内のファイル。`rdc repo up`が適用 |
| フォーク | リポジトリのコピー | ネームスペースとそのボリュームのコピー |
| 全体のコピー | 該当なし | `rdc cluster fork`、`rdc cluster migrate` |

クラスターのノードは、`<cluster>-<pool>-<n>`という名前の通常のマシンとして登録されます。ステータスとターミナルのコマンドは、そのまま使えます。ストアへのバックアップの対象はDockerリポジトリだけです。クラスター内のリポジトリは含まれません。

## クラスターにリポジトリを作成する

リポジトリの置き場所が、ランタイムを決めます。種類を指定するフラグはありません。

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

ほとんどのリポジトリのコマンドは、Kubernetesのリポジトリを受け付け、配置を自分で解決します。`fork`、`push`、`pull`、`up`、`down`、`resize`、`sync`などです。`kubectl`を直接使うには、次のようにします。

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## クラスターにデプロイする

`rdc repo up`は、リポジトリの`manifests/`フォルダー内のすべてのファイルをそのリポジトリのネームスペースに適用し、その後Rediaccfileの`up()`を実行します。サブフォルダーは読み取りません。マニフェストのためのコマンドは、Rediaccfileに必要ありません。

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG`は両方の関数で設定され、`DOCKER_HOST`は設定されません。`renet compose`を含むRediaccfileはクラスターでは拒否されるため、1つのRediaccfileをマシンとクラスターの両方には使えません。Rediaccは、composeファイルをマニフェストに変換しません。

## リポジトリをフォークする

```bash
rdc repo fork orders --tag joseph
```

これは、同じクラスターにネームスペース`orders-joseph`を作成し、すべてのボリュームをコピーして、ワークロードをデプロイします。Cloudflareのトークンがある場合、フォークのURLは、親のワイルドカード証明書のもとで、ただちに有効になります。フォークは常にデータをコピーし、データのサイズにかかわらず数秒で完了します。URLについては、[ネットワーク](/ja/docs/networking)を参照してください。

## クラスター全体をフォークまたは移動する

クラスター全体の操作は、すべてのリポジトリを含む場所全体に対して実行されます。

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

コピーは、電源を入れ直した場合と同じ、クラッシュ整合です。既定では、クラスターのフォークは、書き込みを一時的なオーバーレイに保持します（`--writes local`）。永続的なクローンにするには、`--writes ceph`を渡します。2つのクラスターが1つのホストを共有することはできないため、フォークの移行先は別のクラスターでなければなりません。

## 関連ページ

- [Kubernetesクラスター](/ja/docs/kubernetes-clusters)：宣言、プロビジョニング、スケール、スナップショット
- [Kubernetesプラットフォーム](/ja/docs/kubernetes-platform)：ストレージ、ディストリビューション、レジストリ、URL
- [ネットワーク](/ja/docs/networking)
- [アーキテクチャ](/ja/docs/architecture)
