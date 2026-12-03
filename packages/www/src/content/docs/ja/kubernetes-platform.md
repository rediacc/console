---
title: "Kubernetesプラットフォーム"
description: "Rediaccクラスターのストレージ、対応するディストリビューション、イメージレジストリ、サービスURL、同梱されるサードパーティソフトウェア。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: ja
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetesプラットフォーム

このページでは、Rediaccクラスターがワークロードの下で提供するものを説明します。ストレージ、Kubernetesのディストリビューション、イメージのプル、サービスURLです。コマンドについては、[Kubernetes](/ja/docs/kubernetes)と[Kubernetesクラスター](/ja/docs/kubernetes-clusters)を参照してください。

## ストレージ

永続ボリュームは、別々のコピーオンライトの単位であるため、各リポジトリはほかとは独立してフォークされます。バックエンドは2種類あります。

- **Ceph。** ボリュームはCephのブロックイメージです。Cephのプールは、Kubernetesの外でrenetがプロビジョニングし、各クラスターと各フォークは、分離のために独自のネームスペースを持ちます。Cephは、通常のDockerリポジトリも支え、クラスターのフォークは、Kubernetesの下にあるイメージをクローンします。
- **ローカル。** Cephがない場合、各ボリュームは、マシンのデータストアにある小さなコピーオンライトのイメージファイルで、フォーク時にクローンされます。

データストアのコマンドは、[サーバーリファレンス](/ja/docs/server-reference-storage)を参照してください。

## ディストリビューション

| ディストリビューション | 状態 |
|---|---|
| k3s | 既定。組み込みで、renetがインストールします。同梱のTraefikとロードバランサーは、Rediaccのプロキシを使うため無効になります。 |
| External | kubeconfigを持ち込みます。ヘルスチェックとkubeconfigへのアクセスは動作し、ライフサイクルのコマンドは、対象外であると報告します。 |

クラスターのフォークと移行は、状態を埋め込めないディストリビューションでは、明確なエラーで実行を拒否します。

## イメージレジストリ

コントロールノード上のオプションのプルスルーキャッシュは、上流のレート制限や、プルの拒否を避けられます。docker.io、ghcr.io、quay.ioをキャッシュします。ピアツーピアのミラーにより、ノードはすでにプルしたイメージを共有でき、`rdc cluster create --embedded-registry`で有効にします。レジストリはキャッシュのみであり、フォークや移動では、クラスターがすでに保持しているイメージが引き継がれます。

## サービスURL

KubernetesリポジトリのURLは、一番左のラベルにネームスペースを、2番目にクラスターを置きます。

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

ネームスペースとフォークは、親のワイルドカード証明書とDNSレコードを引き継ぐため、フォークのURLはただちに有効になります。ルーターは、`rediacc.*`の値でアノテーションされたサービスを検出します。これは、Dockerのラベルに相当するKubernetesの仕組みです。[ネットワーク](/ja/docs/networking)を参照してください。

## サードパーティソフトウェア

Rediaccは、k3sをはじめ、複数のサードパーティのバイナリを同梱しています。バージョン、ライセンス、ソースのURLは、次のコマンドで表示できます。

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## 関連ページ

- [Kubernetes](/ja/docs/kubernetes)
- [Kubernetesクラスター](/ja/docs/kubernetes-clusters)
- [アーキテクチャ](/ja/docs/architecture)
