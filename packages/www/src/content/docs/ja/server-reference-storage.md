---
title: "サーバーリファレンス：ストレージ"
description: "サーバー上のデータストアのバックエンド：ローカルのディスクまたはCeph、それぞれでのフォークのコスト、クラスターノード向けのデプロイコマンド。"
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ja
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# サーバーリファレンス：ストレージ

データストアは、マシンのリポジトリを保持します。ローカル（マシン自身のディスク上で、既定）か、外部のCephクラスターのどちらかです。バックエンドは、データストアの作成時に選びます。リポジトリのコマンドは、どちらでも同じように動作します。コマンドの概要は、[サーバーリファレンス：コマンド](/ja/docs/server-reference-commands)を参照してください。

## データストアを初期化する

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

オプションと、移動や廃止のコマンドは、[データストア](/ja/docs/setup-datastore)にあります。

## フォークの違い

- **ローカル：** 各リポジトリは、`rdc repo fork`で個別にフォークします。
- **Ceph：** リポジトリは同じ方法でフォークでき、さらに`rdc datastore fork {datastore} --tag {tag}`でデータストア全体を一度にフォークすることもできます。

どちらでも、フォークは変更されていないデータを元と共有するため、サイズにかかわらず数秒で準備が整い、追加のディスクは変更した分だけ使います。モデルについては、[アーキテクチャ](/ja/docs/architecture)を参照してください。

どちらのバックエンドでも、各リポジトリは専用の鍵で暗号化されます。その下のCephボリュームが二重に暗号化されることはありません。Cephバックエンドでは、ノードのメモリはCephクラスター自身のチューニングに従います。2台目のマシンは同じデータストアを読み取り専用でアタッチできるため、読み取りが中心のスケールアウトに向いています。

## openSUSE LeapのCephパッケージ

openSUSE Leap 16.0では、Rediaccが、上流のOBSリポジトリから、固定された`ceph-common`と`cephadm`のビルドをインストールします。OBSは最新のビルドだけを保持するため、OBSが再ビルドすると、固定されたビルドは消えます。コピーからインストールするには、`/etc/rediacc/ceph-zypper-mirror`の1行目に、URLを1つ書きます。

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

署名の確認は有効なままなので、ミラーは、OBSのリポジトリを変更せずに提供する必要があります。再署名されたリポジトリは、拒否されます。環境変数`REDIACC_CEPH_ZYPPER_MIRROR`はファイルを上書きし、無効な値は、ログに1行出して無視されます。

## クラスターノード

クラスターノードでは、何も入力する必要はありません。`rdc repo up`が、リポジトリの`manifests/`フォルダー内のファイルをそのリポジトリのネームスペースに適用します。`kubectl`を使うには、ワークステーションでクラスターのkubeconfigを指定して実行します。

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

ユーザーのワークフローは、[Kubernetes](/ja/docs/kubernetes)にあり、`rdc cluster`とリポジトリのコマンドで行います。

## 関連ページ

- [サーバーリファレンス](/ja/docs/server-reference)
- [Kubernetesプラットフォーム](/ja/docs/kubernetes-platform)
- [マシンのセットアップ](/ja/docs/setup)
