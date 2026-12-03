---
title: "ストレージと暗号化"
description: "リポジトリをLUKSで暗号化する仕組み、2つのデータストアバックエンド、Kubernetesリポジトリ"
category: "Concepts"
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: ja
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# ストレージと暗号化

リポジトリは、マシンごとのデータストアに置かれた、LUKSで暗号化されたディスクイメージです。このページでは、暗号化モデル、2つのデータストアバックエンド、Kubernetesリポジトリを説明します。全体の設計については、[アーキテクチャ](/ja/docs/architecture)を参照してください。

## LUKS暗号化

リポジトリは、サーバーのデータストア（既定は`/mnt/rediacc`）に保存されます。各リポジトリは次のようになっています。

1. 認証情報と呼ばれる、ランダムに生成された暗号化パスフレーズを持ちます。
2. 1つのイメージファイル`{datastore}/repos/{guid}.img`です。
3. アクセス時に`cryptsetup`で開かれます。

認証情報はCLIのconfigに保存され、サーバーには**決して**保存されません。そのため、認証情報がなければデータは読み取れません。autostartを有効にすると、起動時にリポジトリをマウントできるよう、2つ目のキーファイルがサーバーに残ります。

## ストレージバックエンド

バックエンドは、`datastore init`の時点で一度だけ選びます。

| バックエンド | データの置き場所 | フォークの仕組み |
|---|---|---|
| **Local**（既定） | マシンのディスク上にある、ループバックのBTRFSファイルシステム。その中にLUKSイメージが入ります | `cp --reflink=always`を1回 |
| **Ceph RBD** | 外部のCephクラスターのRBDイメージ。その上に素のBTRFSを置きます | RBDのスナップショット、保護、クローン |

どちらのバックエンドも同じリポジトリモデルを提供するため、`repo`コマンド、バックアップ、フォークの動作は同一です。Cephでは、データストアの層でLUKSは使われず、テナントごとの分離はRADOSの名前空間で実現されます。各バックエンドの初期化は[マシンのセットアップ](/ja/docs/setup)、データストアのコマンドは[サーバーリファレンス](/ja/docs/server-reference)を参照してください。

## Kubernetesリポジトリ

マシンは**クラスター**もホストできます。クラスターがコンテナーで、Kubernetesリポジトリはその内側のネームスペースです。

- 各ノードのクラスターの状態は、コピーオンライトのイメージファイルに保存されるため、クラスターはイメージの集合としてフォークや移行ができます。
- Kubernetesリポジトリは、ネームスペース`<repo>`とそのボリュームです。永続ボリュームは別々のコピーオンライトの単位であり、リポジトリごとのフォークが互いに独立しています。
- `KUBECONFIG`は、Dockerリポジトリで`DOCKER_HOST`が注入されるのと同じ方法で注入されます。

`rdc cluster fork`は、データを含むクラスター全体をクローンし、`rdc cluster migrate`は、短い切り替え時間で別のマシンやデータセンターへ移行します。モデル、コマンド、実測した切り替え時間は[Kubernetes](/ja/docs/kubernetes)を参照してください。

## 関連ページ

- [アーキテクチャ](/ja/docs/architecture)
- [マシンのセットアップ](/ja/docs/setup)
- [Kubernetes](/ja/docs/kubernetes)
