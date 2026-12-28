---
title: "公開トラフィックのセットアップ"
description: "マシンのベースドメイン、パブリックアドレス、TLSの連絡先を設定し、プロキシの設定をプッシュします。"
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: ja
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 公開トラフィックのセットアップ

インターネットにリポジトリを公開するマシンには、ベースドメイン、パブリックアドレス、TLSの連絡先が必要です。これらのインフラ設定はconfigに保存され、1回のプッシュで、リポジトリのサービスにトラフィックをルーティングするリバースプロキシがデプロイされます。

## マシンを設定する

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| オプション | 範囲 | 説明 |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | マシン | パブリックなIPv4アドレス |
| `--public-ipv6 <ip>` | マシン | パブリックなIPv6アドレス |
| `--base-domain <domain>` | マシン | アプリケーションのベースドメイン |
| `--cert-email <email>` | config | 証明書のためにLet's Encryptに渡されるアドレス。有効期限の通知は送られません |
| `--cf-dns-token <token>` | config | 証明書のチャレンジに使う、CloudflareのDNS APIトークン |
| `--tcp-ports <ports>` | マシン | 転送する追加のTCPポート。カンマ区切り（`25,143,993`） |
| `--udp-ports <ports>` | マシン | 転送する追加のUDPポート（`53`） |

マシンの範囲のオプションは、1台のマシンに適用されます。configの範囲のオプション（`--cert-email`、`--cf-dns-token`）は、一度設定すれば、configのすべてのマシンで共有されます。プロキシのエントリポイントは、設定されたアドレスファミリーに対してだけ存在します。

結果を確認します。

```bash
rdc machine infra show server-1
```

## 設定をプッシュする

```bash
rdc machine infra push server-1
```

プッシュは、対応するRediaccエージェントをデプロイし、リバースプロキシとそのサービスを設定し、DNSトークンが設定されている場合は、マシンのCloudflareのDNSレコード（`server-1.example.com`と`*.server-1.example.com`）を作成します。ないレコードは作成され、アドレスが変わったレコードは更新され、正しいレコードはそのまま残されます。トークンがない場合、DNSは警告とともにスキップされます。

リポジトリごとのワイルドカードのレコードは、`rdc repo up`が作成します。

## 結果を確認する

1. `rdc machine infra show server-1`を実行して、保存された設定を確認します。
2. `rediacc.service_port`ラベルを持つサービスのリポジトリをデプロイします。
3. デプロイの最後に`rdc repo up`が表示するURLを開きます。

新しいルートは、デプロイの数秒後に有効になります。

## マシン間で証明書を共有する

証明書は、configにキャッシュされます。`rdc machine infra tls push <machine>`は、キャッシュをマシンにコピーし、`tls pull`はそこからダウンロードし、`tls status`は、キャッシュされた一覧を表示します。証明書の流れについては、[ネットワーク](/ja/docs/networking)を参照してください。

## 関連ページ

- [ネットワーク](/ja/docs/networking)：ラベル、ルーティング、DNSレコード
- [マシンのセットアップ](/ja/docs/setup)：基本のセットアップ
- [クラウドプロビジョニング](/ja/docs/setup-cloud-provisioning)：インフラを自動で設定できます
