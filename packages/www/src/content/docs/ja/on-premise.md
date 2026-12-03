---
title: "オンプレミスインストール"
description: "運用担当者が管理するマシンに、Rediaccのアカウントサーバーを1つのコマンドでインストールし、最新の状態に保ちます。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: ja
sourceHash: "ad1d0279cc629974"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# オンプレミスインストール

Rediaccは、アカウントサーバー、Webポータル、CLIの配布を、お客様が管理するインフラ上で動かせます。`rdc server install`は、SSHで到達できるマシンに対して、すべての作業を処理します。マシンのチェック、renetのセットアップ、DNS、TLS、キーの生成、ライセンス、起動、オーナーアカウントです。登録済みのアカウントが必要です（`rdc auth login`）。その後、サーバーは、プランの上限の範囲内で、自身のライセンスを管理します。

すべての値にフラグがあります。ターミナルでは、不足している値を尋ねられます。`--yes`を付けると、何も尋ねられず、不足している値は拒否されます。各手順は記録されるため、再実行すると、完了したものはスキップされます。

## インストール

マシンは、あらかじめ存在している必要があります。データセンターのサーバーや、LAN上のデバイスです。クラウドのVMは、先に`rdc machine provision`で作成します。

1. 設定済みのマシンにインストールするか、アドレスを指定して新しいマシンを登録します。

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port`と`--name`で、SSHのポートと、登録するマシン名を設定します。

2. インストールが表示するDNSレコードを作成します。サーバーのドメインと、そのバックアップストアのドメイン（`--store-domain`）の、AレコードとAAAAレコードが一覧表示され、両方が解決されるまで待機します。ゾーンにレコードが書き込まれることはありません。`--no-dns-wait`を付けると、表示だけして続行します。LAN内の名前に向いています。

3. `--tls`でTLSの方法を選びます。

   | 方法 | 必要なもの |
   |---|---|
   | `letsencrypt` | インターネットから、80番と443番のポートに到達できること。`--cert-email`が、有効期限の通知を受け取ります。 |
   | `cloudflare` | DNS-01チャレンジ用の`--cf-token` |
   | `byo` | 両方のドメインを対象とする、PEM形式の証明書のための`--tls-cert`と`--tls-key`。`--tls-ca`は、ヘルスチェックが使うCAを指定します。 |

4. リカバリーバンドルを保存します。ターミナルでは、インストールの最後に、署名キーとオブジェクトストアの認証情報が、一度だけ表示されます。ログに記録されることはなく、`--output json`にも含まれません。いつでも、もう一度書き出せます。

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out`は、オーナーだけが読める権限でファイルを書き込みます。指定しない場合、バンドルは標準出力に出力されます。`--bws-project <id>`を付けると、キーがBitwarden Secrets Managerのプロジェクトにもコピーされます。付けない場合、キーがマシンの外に出るのは、リカバリーバンドルだけです。

サーバーイメージの既定は、`ghcr.io/rediacc/server:latest`です。`--image`で別の参照を選び、`--image-file`で`docker save`のtarを送り、`--local-image`で、ローカルのDockerから`--image`を保存して送ります。後ろの2つは、マシンからレジストリにアクセスせずに済みます。

## ステータスを確認する

```bash
rdc server status accounts.example.com
```

ステータスには、ヘルス、ティア、証明書、イメージが表示されます。デバイスにそのドメインのインストール記録がない場合は、`--machine`と`--repo`で、対象を指定します。

## 更新

| コンポーネント | コマンド |
|---|---|
| CLI | `rdc update` |
| マシン上のrenet | `rdc machine setup <machine>` |
| サーバーイメージとテンプレート | `rdc server upgrade <domain>` |

`rdc server upgrade`は、ロールバックのポイントとしてリポジトリをフォークし、新しいイメージを配置し、組み込みのテンプレートのほうが新しい場合はそれを再適用して、再起動します。インストールと同じく、`--image`、`--image-file`、`--local-image`を受け付けます。

## 関連ページ

- [オンプレミスのライセンス](/ja/docs/on-premise-licensing)：委任証明書と更新
- [オンプレミスのオフラインとCLI](/ja/docs/on-premise-offline)：エアギャップ環境のインストールと、サーバーからのCLI
- [ライセンスチェーンと委任](/ja/docs/license-chain)
- [リリースチャンネル](/ja/docs/release-channels)
