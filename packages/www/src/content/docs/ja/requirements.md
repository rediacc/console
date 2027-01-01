---
title: "要件"
description: "Rediaccを実行するための、対応するワークステーションとサーバーのプラットフォーム。"
category: "Guides"
tags:
  - getting-started
subcategory: setup
order: 0
language: ja
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

サーバーは、Rediaccエージェントをrootとして実行します。エージェントは、各リポジトリを暗号化された状態に保ち、それぞれに分離された専用のDockerデーモンを用意します。どのツールがどこで動くかは、[CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)を参照してください。

### 対応するオペレーティングシステム

5つのディストリビューションが、すべてのプルリクエストでテストされており、サポートされるのはこれらだけです。すべて`x86_64`で動作します。

| OS | バージョン | カーネル | 強制アクセス制御 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS（推奨） | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmorが利用可能 |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4以降 | AppArmor |
| Oracle Linux | 10（UEKを使用） | UEK | SELinux enforcing |

Dockerがあるそのほかのsystemdディストリビューションでも動作する場合がありますが、予告なく、アップグレード時に壊れる可能性があります。

Rediaccの暗号化ストレージには、標準のRHEL 10のカーネルに含まれていないカーネルのストレージモジュールが必要です。そのため、Rocky Linux 10、AlmaLinux 10、RHEL 10はサーバーにできません。Oracle Linux 10は、Unbreakable Enterprise Kernel（UEK）にそれが含まれているため、サーバーにできます。

### Oracle Linux 10：Landlockを有効にする

LandlockはUEKに組み込まれていますが、既定のブートリストには含まれておらず、リポジトリのシェルと転送に必要です。追加して、再起動します。

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### セキュリティポリシー

セットアップは、独自のSELinuxポリシーやAppArmorのプロファイルをインストールしません。リポジトリのコンテナーは、すべての対応OSで、ホストの既定のコンテナーポリシーのもとで動作します。サービスがAppArmorのプロファイルから外れるのは、そのcomposeファイルで`security_opt: [apparmor=unconfined]`を指定した場合だけです。より厳格なコンテナーの制限が必要なホストは、デプロイの前に設定する必要があります。セットアップ中の拒否については、[Rediaccのルール](/ja/docs/rules-of-rediacc)と[トラブルシューティング](/ja/docs/troubleshooting)を参照してください。

### アカウントとリソース

- `sudo`権限を持つユーザー。パスワードなしが望ましい
- `~/.ssh/authorized_keys`にある、ワークステーションの公開鍵
- 少なくとも20 GBの空きディスク。大きなワークロードには、さらに必要です
- Dockerイメージをプルするためのインターネットアクセス、またはプライベートレジストリ

### セットアップでインストールされるもの

`rdc machine setup`は、Docker、containerd、ディスク暗号化のツール、Rediaccエージェントをインストールします。手動でインストールする必要があるものはありません。`--offline`を指定した場合は、Dockerとそのツールが、すでに存在している必要があります。

**複数のマシン。** まずは1台のサーバーで十分です。それを超えて広げるには、最大4つの手順があり、どれも任意です。

1. **1台のサーバー。** `rdc machine setup`は、サーバー自身のディスク上に、ローカルのデータストアを作成します。[データストア](/ja/docs/setup-datastore)を参照してください。
2. **複数のサーバー。** `rdc repo push <repo> --to <machine>`は、リポジトリを別のサーバーへコピーし、`rdc repo migrate <repo> --to <machine>`は、短時間の停止だけで移します。[マシン間のコピー](/ja/docs/backup-restore-machine-copy)と[リポジトリを移行する](/ja/docs/repositories-migrate)を参照してください。
3. **共有ストレージ。** 外部のCephクラスター上のデータストアは、データを多数のディスクとマシンに分散します。同時にデータストアを保持するのは1台のマシンで、`rdc datastore attach <datastore> --to <machine>`で別のマシンへ移せるため、故障したマシンのストレージを引き継げます(`--force`は、きれいに手放さなかった保持元を遮断します)。[Cephで共有ストレージを使う](/ja/docs/setup-datastore#use-ceph-for-shared-storage)を参照してください。
4. **クラスター。** `rdc cluster create`は、Kubernetes(k3s)クラスターを構築します。ボリュームがCeph上にあれば、`rdc cluster fork`と`rdc cluster migrate`で、稼働中のクラスター全体を、同じCephストレージ上のほかのマシンへコピーまたは移動できます。[Kubernetes](/ja/docs/kubernetes)と[Kubernetesクラスター](/ja/docs/kubernetes-clusters)を参照してください。

クラスターの各ノードは1台のマシンとして数えます。[マシンとクラスター](/ja/docs/subscription-licensing-slots#clusters)を参照してください。

## ローカルの仮想マシン

`rdc ops`でデプロイをローカルでテストするには、LinuxのKVM、またはmacOSのQEMUが必要です。[実験的なVM](/ja/docs/experimental-vms)を参照してください。

## 関連ページ

- [インストール](/ja/docs/installation)
- [マシンのセットアップ](/ja/docs/setup)
- [クイックスタート](/ja/docs/quick-start)
- [制限とクォータ](/ja/docs/limits)と[サブスクリプションとライセンス](/ja/docs/subscription-licensing)：プランごとのマシンの上限
