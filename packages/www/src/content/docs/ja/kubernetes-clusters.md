---
title: "Kubernetesクラスター"
description: "rdc clusterで、クラスターの宣言、プロビジョニング、スケール、スナップショット、削除を行います。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: ja
sourceHash: "155c44d3026e15c4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetesクラスター

クラスターは、プライベートネットワーク上にあるノードプールの名前付きの集合です。まずconfigに宣言し、その後でプロビジョニングします。このページでは、ライフサイクルのコマンドを扱います。モデルとフォークについては、[Kubernetes](/ja/docs/kubernetes)を参照してください。

## クラスターを作成する

1. クラスターとそのプールを宣言します。この時点では、何もプロビジョニングされません。

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:3
   ```

   プールの指定は、`name:role:count[:size]`の形式です。ロールは、`ceph`、`k8s-server`、`k8s-agent`、`hyperconverged`です。hyperconvergedのノードは、ストレージとKubernetesを一緒に実行します。両者がメモリを奪い合うため、明示的にオプトインする必要があります。

2. マシンをプロビジョニングし、それぞれにRediaccエージェントをセットアップして、コンポーネントをインストールします。Cephが先です。

   ```bash
   rdc cluster create prod
   ```

クラウドプロバイダーは、`rdc machine provision`と同じく、OpenTofuを通じてプロビジョニングされます。`--provider kvm`は、ローカルのテスト用クラスターを作成します（[実験的なVM](/ja/docs/experimental-vms)を参照）。

## クラスターを確認して変更する

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool k8s --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent`のプールは、その場でスケールします。`ceph`のプールを増やすには、cephadmを直接使います。

## kubeconfigを取得する

```bash
rdc cluster kubeconfig prod
```

kubeconfigは、必要に応じてSSH経由で取得され、オーナーだけが読める権限でローカルにキャッシュされます。configファイルに保存されることはありません。

## クラスターのスナップショットを取る

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

スナップショットは、Cephを使うすべてのデータストアを同じ瞬間に取得し、何も停止しません。クラッシュ整合であり、特定の書き込みを含めたい場合は、先にそれを同期します。ローカルバックエンドのデータストアは、スナップショットの対象外として一覧表示されます。

## 関連ページ

- [Kubernetes](/ja/docs/kubernetes)
- [Kubernetesプラットフォーム](/ja/docs/kubernetes-platform)
- [マシンのセットアップ](/ja/docs/setup)
