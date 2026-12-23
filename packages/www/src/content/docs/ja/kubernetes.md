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
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

Kubernetesクラスターは、Dockerリポジトリと同じモデルに従います。クラスターはマシンの名前付きの集合で、リポジトリはその中のネームスペースであり、フォークはデータを瞬時にコピーします。稼働中のクラスターは、データも含めて、フォークしたり、短い切り替え時間で同じCephストレージ上の別のマシンに移動したりできます。ワークロードは移行先で再起動するため、ダウンタイムがゼロなのではなく、計測された切り替え時間があります。別のCephストレージ上のクラスターへの移動は実験的機能です。コマンドは対応していますが、最初から最後まで動作することはまだ実証されていません。

クラスターは、Rediaccがインストールして管理する[k3s](https://k3s.io/)で動作します。

## 概念

| 概念 | Dockerリポジトリ | Kubernetesリポジトリ |
|---|---|---|
| 実行環境 | 分離されたDockerデーモン | クラスター内のネームスペース |
| 環境変数 | `DOCKER_HOST` | `KUBECONFIG` |
| デプロイのラッパー | `renet compose` | `renet kube` |
| フォーク | リポジトリのコピー | ネームスペースとそのボリュームのコピー |
| 全体のコピー | 該当なし | `rdc cluster fork`、`rdc cluster migrate` |

クラスターのノードは、`<cluster>-<pool>-<n>`という名前の通常のマシンとして登録されます。ステータス、ターミナル、バックアップのコマンドは、そのまま使えます。

## クラスターにリポジトリを作成する

リポジトリの置き場所が、ランタイムを決めます。種類を指定するフラグはありません。

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

ほとんどのリポジトリのコマンドは、Kubernetesのリポジトリを受け付け、配置を自分で解決します。`fork`、`push`、`pull`、`up`、`down`、`resize`、`sync`などです。`kubectl`を直接使うには、次のようにします。

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Rediaccfileで両方のランタイムに対応する

リポジトリをDockerとKubernetesの間で移すのは、マニフェストの変換ではなく、規約に頼っています。`up()`と`down()`の中で両方の経路を用意しているリポジトリは、どちらの方向にも自由に移動できます。`KUBECONFIG`はクラスターが対象のときに、`DOCKER_HOST`はマシンが対象のときに設定されます。

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

移行先のランタイムに対応していないリポジトリは、データ転送の後に拒否され、不足している経路を示すメッセージが表示されます。データが壊れることはありません。

## リポジトリをフォークする

```bash
rdc repo fork shop --tag joseph
```

これは、同じクラスターにネームスペース`shop-joseph`を作成し、すべてのボリュームをコピーして、ワークロードをデプロイします。フォークのURLは、親のワイルドカード証明書のもとで、ただちに有効になります。フォークは常にデータをコピーし、データのサイズにかかわらず数秒で完了します。URLについては、[ネットワーク](/ja/docs/networking)を参照してください。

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
