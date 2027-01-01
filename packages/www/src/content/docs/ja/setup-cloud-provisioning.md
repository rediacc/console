---
title: "クラウドプロビジョニング"
description: "rdc CLIから、クラウドプロバイダー上のサーバーを作成、破棄します。セットアップとプロキシの設定も含まれます。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: ja
sourceHash: "c11ae943b94e8040"
sourceCommit: "8f6b79c367106d4c05b4d70105b14fb132b0e08a"
---

# クラウドプロビジョニング

サーバーを手作業で作成する代わりに、クラウドプロバイダーを一度登録しておけば、`rdc machine provision`が、仮想マシンを作成し、登録して、セットアップします。プロビジョニングは、[OpenTofu](https://opentofu.org/)を通じて実行され、ワークステーションにインストールされている必要があります。

## 準備

1. [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/)から、OpenTofuをインストールします。
2. 新しいサーバーが信頼するよう、SSHキーをconfigに登録します。

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. プロバイダーのAPIトークンを、環境変数にエクスポートします。トークンを、コマンドラインで渡すことはありません。

## プロバイダーを追加する

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| オプション | 説明 |
|--------|-------------|
| `--provider <source>` | `linode/linode`や`hetznercloud/hcloud`などの、既知のプロバイダー。テスト済みはごく一部です。AWS、Azure、Google Cloudの設定はまだテストしていません |
| `--source <source>` | カスタムプロバイダーのOpenTofuのソース。`--resource`、`--ipv4-output`、`--ssh-key-attr`でマッピングします |
| `--token-env <var>` | APIトークンを保持する環境変数 |
| `--region <region>`、`--type <type>`、`--image <image>` | 新しいマシンの既定値 |
| `--ssh-user <user>` | SSHユーザー。既定は`root`です |

`--provider`または`--source`のどちらかが必須です。`rdc provider list`は、登録済みのプロバイダーを表示し、`rdc provider remove <name>`は、1つを削除します。

## マシンをプロビジョニングする

```bash
rdc machine provision prod-2 --provider my-linode
```

このコマンドは、次のことを行います。

1. 仮想マシンを作成します。
2. SSHの準備ができるまで待ちます。
3. マシンをconfigに登録します。
4. Rediaccエージェントとその依存関係をインストールします。
5. プロキシとDNSを設定します。`--base-domain`を指定しない場合、ベースドメインは、同じ構成のほかのマシンから取得されます。

`--region`、`--type`、`--image`は、1台のマシンについて、プロバイダーの既定値を上書きします。`--no-infra`は、プロキシとDNSの手順を省略し、`--debug`は、詳細な出力を表示します。

## マシンのプロビジョニングを解除する

```bash
rdc machine deprovision prod-2
```

このコマンドは、仮想マシンを破棄し、configから削除します。`--force`を指定しない限り、確認を求め、`machine provision`で作成されたマシンにだけ動作します。`--archive-repos`は、マシンに配置されたリポジトリのconfigのエントリを、認証情報を保持したままアーカイブし、リストアできるようにします。

このコマンドは、まずマシン上のリポジトリを一覧表示します。現在のconfigに名前がないリポジトリが1つでもある場合や、一覧を読み取れない場合は、`--force`を指定していても拒否されます。別のconfigのリポジトリが失われるためです。なくなった、または応答しなくなったマシンは、`rdc machine remove prod-2`でconfigから外します。このコマンドは何も破棄しません。サーバーがまだ存在する場合は、その後プロバイダー側で削除してください。

## 関連ページ

- [マシンのセットアップ](/ja/docs/setup)：手作業で作成したサーバー向け
- [公開トラフィックのセットアップ](/ja/docs/setup-infrastructure)：プロキシとDNSの手順
- [バックアップとリストア](/ja/docs/backup-restore)：プロビジョニングを解除する前に、リポジトリを保護します
