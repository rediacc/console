---
title: "サーバーリファレンス：ストレージ"
description: "サーバー上のデータストアのバックエンド：ローカルのBTRFSまたはCeph RBD、それぞれでのフォークの仕組み、クラスターノード向けのrenet kube。"
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: ja
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# サーバーリファレンス：ストレージ

データストアは、マシンのリポジトリを保持します。ローカル（マシンのディスク上のBTRFSファイルシステムで、既定）か、RBDイメージを通じた外部のCephクラスターのどちらかです。バックエンドは、データストアの初期化時に選びます。リポジトリのコマンドは、どちらでも同じように動作します。コマンドの概要は、[サーバーリファレンス：コマンド](/ja/docs/server-reference-commands)を参照してください。

## データストアを初期化する

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## フォークの違い

- **ローカル：** フォークは、リポジトリイメージのBTRFS reflinkです。
- **Ceph：** フォークは、保護されてクローンされたRBDのスナップショットです。データストアのレベルでは、`renet datastore fork --parent {image} --tag {tag}`で作成します。

どちらも、データのサイズにかかわらず、コピーオンライトで、一定の時間で完了します。モデルについては、[アーキテクチャ](/ja/docs/architecture)を参照してください。

Cephバックエンドには、イメージごとの暗号化の層がないため、ノードのメモリは、Cephデーモンのチューニングに従います。2つ目のクライアントは、同じイメージを、ローカルのコピーオンライトのオーバーレイとともに読み取り専用でマップできるため、読み取りが中心のスケールアウトに向いています。

## openSUSE LeapのCephパッケージ

openSUSE Leap 16.0では、`renet ceph install`が、上流のOBSリポジトリから、固定された`ceph-common`と`cephadm`のビルドをインストールします。OBSは最新のビルドだけを保持するため、OBSが再ビルドすると、固定されたビルドは消えます。コピーからインストールするには、`/etc/rediacc/ceph-zypper-mirror`の1行目に、URLを1つ書きます。

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

署名の確認は有効なままなので、ミラーは、OBSのリポジトリを変更せずに提供する必要があります。再署名されたリポジトリは、拒否されます。環境変数`REDIACC_CEPH_ZYPPER_MIRROR`はファイルを上書きし、無効な値は、ログに1行出して無視されます。

## クラスターノード

クラスターノードでは、`renet kube`が、`renet compose`に相当します。`KUBECONFIG`を設定し、Rediaccfileの`up()`から、マニフェストやHelmチャートを適用します。

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

ユーザーのワークフローは、[Kubernetes](/ja/docs/kubernetes)にあり、`rdc cluster`とリポジトリのコマンドで行います。

## 関連ページ

- [サーバーリファレンス](/ja/docs/server-reference)
- [Kubernetesプラットフォーム](/ja/docs/kubernetes-platform)
- [マシンのセットアップ](/ja/docs/setup)
