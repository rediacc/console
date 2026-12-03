---
title: "要件"
description: "Rediaccを実行するための、対応するワークステーションとサーバーのプラットフォーム。"
category: "Guides"
tags:
  - getting-started
subcategory: setup
order: 0
language: ja
sourceHash: "18420e7e33cfeb06"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 要件

関わるマシンは2種類です。`rdc` CLIを実行するワークステーションと、リポジトリをホストする1台以上のサーバーです。ワークステーションがSSHでサーバーを操作するため、双方の要件は異なります。

## ワークステーション

| プラットフォーム | 最小要件 |
|----------|---------|
| macOS | 12（Monterey）、IntelまたはApple Silicon |
| Linux x86_64 | glibc 2.31以降（Ubuntu 20.04、Debian 11、Fedora 34以降） |
| Windows | 10。PowerShellインストーラー経由 |

ワークステーションには、SSHキーペアと、各サーバーのSSHポート（既定は22）へのネットワークアクセスも必要です。Alpine 3.19以降とArch Linuxも、CLIはインストールできますが、サーバーにはできません。[インストール](/ja/docs/installation)を参照してください。

## サーバー

サーバーは、`renet`をrootとして実行します。暗号化されたディスクイメージと、リポジトリごとに分離された1つのDockerデーモンを管理します。2つのバイナリの使い分けは、[rdcとrenetの違い](/ja/docs/rdc-vs-renet)を参照してください。

### 対応するオペレーティングシステム

5つのディストリビューションが、すべてのプルリクエストでテストされており、サポートされるのはこれらだけです。すべて`x86_64`で動作します。

| OS | バージョン | カーネル | 強制アクセス制御 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS（推奨） | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmorが利用可能 |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4以降 | AppArmor |
| Oracle Linux | 10（UEKを使用） | UEK | SELinux enforcing |

Dockerとcryptsetupがあるそのほかのsystemdディストリビューションでも動作する場合がありますが、予告なく、アップグレード時に壊れる可能性があります。

Rediaccの暗号化ストレージには、`btrfs`カーネルモジュールが必要です。標準のRHEL 10のカーネルには含まれていないため、Rocky Linux 10、AlmaLinux 10、RHEL 10はサーバーにできません。Oracle Linux 10は、Unbreakable Enterprise Kernel（UEK）にbtrfsが含まれているため、サーバーにできます。

### Oracle Linux 10：Landlockを有効にする

LandlockはUEKに組み込まれていますが、既定のブートリストには含まれておらず、リポジトリのシェルと転送に必要です。追加して、再起動します。

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### セキュリティポリシー

セットアップは、独自のSELinuxポリシーやAppArmorのプロファイルをインストールしません。リポジトリのコンテナーは、すべての対応OSで、ホストの既定のコンテナーポリシーのもとで動作します。唯一の例外は、チェックポイントとリストア用にラベルを付けたコンテナーで、AppArmorによる制限なしで動作します。より厳格なコンテナーの制限が必要なホストは、デプロイの前に設定する必要があります。セットアップ中の拒否については、[Rediaccのルール](/ja/docs/rules-of-rediacc)と[トラブルシューティング](/ja/docs/troubleshooting)を参照してください。

### アカウントとリソース

- `sudo`権限を持つユーザー。パスワードなしが望ましい
- `~/.ssh/authorized_keys`にある、ワークステーションの公開鍵
- 少なくとも20 GBの空きディスク。大きなワークロードには、さらに必要です
- Dockerイメージをプルするためのインターネットアクセス、またはプライベートレジストリ

### セットアップでインストールされるもの

`rdc machine setup`は、Docker、containerd、cryptsetup、`renet`バイナリをインストールします。手動でインストールする必要があるものはありません。`--offline`を指定した場合は、Dockerとそのツールが、すでに存在している必要があります。

## ローカルの仮想マシン

`rdc ops`でデプロイをローカルでテストするには、LinuxのKVM、またはmacOSのQEMUが必要です。[実験的なVM](/ja/docs/experimental-vms)を参照してください。

## 関連ページ

- [インストール](/ja/docs/installation)
- [マシンのセットアップ](/ja/docs/setup)
- [クイックスタート](/ja/docs/quick-start)
- [制限とクォータ](/ja/docs/limits)と[サブスクリプションとライセンス](/ja/docs/subscription-licensing)：プランごとのマシンの上限
