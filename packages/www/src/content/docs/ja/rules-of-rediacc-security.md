---
title: "セキュリティのルール"
description: "Rediaccのリポジトリの、暗号化、認証情報、サンドボックス、ホストのセキュリティポリシー。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: ja
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# セキュリティのルール

リポジトリは、保存時に暗号化され、互いに分離されています。アプリケーションと運用担当者の作業に影響するいくつかの点を、ここにまとめています。

## 暗号化と認証情報

- 標準のリポジトリでは、**暗号化は必須**で、リポジトリごとに独自のキーを持ちます。
- **認証情報は、CLIのconfigにあります。** 既定のconfigでは、`~/.config/rediacc/rediacc.json`です。configを失うと、暗号化されたボリュームへのアクセスを失うため、バックアップしてください。
- **認証情報をコミットしないでください。** `env_file`、リポジトリごとのシークレット（[リポジトリ](/ja/docs/repositories-secrets)を参照）、`up()`で生成したシークレットを使います。
- **分離。** 各リポジトリのDockerデーモン、ネットワーク、ストレージは、マシン上のほかのすべてのリポジトリから分離されています。

## サンドボックス

AIエージェントは、既定でフォークのみのモードで動作します。各リポジトリには、独自のSSHキーがあり、すべての接続はサンドボックス化されています。ほかのリポジトリは読み取れず、ホームディレクトリへの書き込みはリポジトリごとで、境界はカーネルが強制します。

サンドボックス内では、`sudo`は`no new privileges flag is set`で失敗します。これは意図的な動作です。サンドボックスは権限昇格を禁止し、リポジトリの所有者は、リポジトリ内で必要なすべての権限を、すでに持っています。特権が必要なホストでの作業は、サンドボックスの外で行うか、`rdc repo up`でデプロイするRediaccfileの`up()`から実行してください。

## ホストのセキュリティポリシー

`rdc machine setup`は、独自のSELinuxポリシーやAppArmorのプロファイルをインストールしません。コンテナーは、すべての対応OSで、ホストの既定のポリシーのもとで動作します。コンテナーの層でより厳格な制限が必要なホストは、デプロイの前に設定する必要があります。

| OS | 既定のポリシー |
|----|----------------|
| Ubuntu 24.04、openSUSE Leap 16.0 | 標準のDockerコンテナープロファイルを使うAppArmor |
| Fedora 43、Oracle Linux 10 | SELinux enforcing、標準のコンテナーコンテキスト。追加のポリシーなし |
| Debian 13 | AppArmorは利用可能ですが、すべてのドメインで強制されません。Dockerのプロファイルは適用されます |

唯一の例外は、`rediacc.checkpoint=true`のラベルを付けたコンテナーで、AppArmorによる制限なしで動作します（[ライブマイグレーションのルール](/ja/docs/rules-of-rediacc-criu)を参照）。セットアップがSELinuxの拒否で失敗した場合は、[トラブルシューティング](/ja/docs/troubleshooting)を参照してください。

## 関連ページ

- [Rediaccのルール](/ja/docs/rules-of-rediacc)
- [要件](/ja/docs/requirements)
- [セキュリティモデル](/ja/docs/security-model)
