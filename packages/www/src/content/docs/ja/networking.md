---
title: "ネットワーク"
description: "分離されたリポジトリ内のサービスに到達できるようにする仕組み。カーネルによるネットワークの分離、リバースプロキシ、自動ルート、デプロイの実例。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: ja
sourceHash: "fc64105ce4d0a360"
sourceCommit: "ee7c0947f5b215a3c314a58358e6260795c50bbb"
---

# ネットワーク

すべてのリポジトリは、独自のループバックIPの範囲を持つ、分離された専用のDockerデーモンで動作します。マシン上のリバースプロキシは、ラベルから稼働中のコンテナーを検出し、TLSやTCP/UDPの転送を含めて、インターネットからのトラフィックをそこへルーティングします。このページでは、モデルと、完全なデプロイを説明します。詳細は、子ページにあります。

サービスがどのようにループバックIPを取得するか、また`.rediacc.json`のスロットの仕組みについては、[サービス](/ja/docs/services-networking)を参照してください。

## ネットワークの分離

分離は自動で行われ、Linuxカーネル6.1以降が必要です。

- サービスは、通常どおり`0.0.0.0`または`127.0.0.1`にバインドします。カーネルが、そのアドレスを、サービスに割り当てられたループバックIPに書き換えます。
- リポジトリ自身の`/26`の範囲外にあるループバックIPへの接続はブロックされるため、リポジトリが別のリポジトリに到達することはありません。例外はフォークだけで、親の範囲への接続は、フォーク自身のサービスにリダイレクトされます（[制限](/ja/docs/limits)を参照）。

## ルーティングの仕組み

各マシンでは、2つのコンポーネントが動作します。ルートサーバーは、すべてのリポジトリのデーモンにわたってコンテナーを検出し、そのラベルを読み取ります。Traefikは、数秒ごとにルートサーバーをポーリングし、その結果を適用します。HTTP/HTTPSのルーティング、TLSの終端、TCP/UDPの転送です。

`renet compose`で起動したコンテナーは、プロキシを手動で設定しなくても、ルーティングできるようになります。マシンのrenetを更新すると、ルートサーバーが短時間再起動します。その間、Traefikは最後に把握した設定で提供し続けるため、トラフィックは中断されず、アプリケーションのコンテナーにも触れません。

ルーティングを制御するラベルには、2つの層があります。

- **`rediacc.*`ラベル**は自動的に注入されます。これだけを持つコンテナーには、自動のルート`{service}.{repo}.{machine}.{baseDomain}`が割り当てられます。フォークには、親のワイルドカード証明書のもとで、`{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`が割り当てられるため、フォークに新しい証明書は不要です。
- **`traefik.*`ラベル**は、カスタムドメイン、TLS、エントリポイントのために、composeファイルに書きます。

両方の層については、[ルーティングラベル](/ja/docs/networking-labels)を参照してください。

## Webアプリケーションをデプロイする

ここでは、TLSつきで`app.example.com`にアプリをデプロイします。データベースにはTraefikのラベルがなく、内部にとどまります。

1. マシンを一度だけ設定します（[マシンのセットアップ](/ja/docs/setup#infrastructure-configuration)）。

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

2. `app.example.com`のAレコードを、マシンのパブリックIPに向けます（[DNSとポート](/ja/docs/networking-dns-ports)）。
3. `docker-compose.yml`のサービスにラベルを追加します。

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. `up()`で`renet compose -- up -d`を実行するRediaccfileから、リポジトリを起動します。

   ```bash
   rdc repo up my-app
   ```

数秒以内にルートが検出され、証明書が要求されて、`https://app.example.com`が有効になります。

## トラブルシューティング

マシン上で、`renet proxy status`、`renet proxy routes`、`renet proxy health`を使って確認します。

| 問題 | 原因 | 対処 |
|---|---|---|
| サービスがルートに表示されない | コンテナーが停止している、またはラベルがない | リポジトリのデーモン上でコンテナーとそのラベルを確認します |
| 証明書が発行されない | DNSがマシンを指していない、またはCloudflareのトークンが無効 | DNSの解決とトークンの権限を確認します |
| 502 Bad Gateway | アプリケーションが`loadbalancer.server.port`でリッスンしていない | ポートをアプリケーションに合わせます |
| TCPポートに到達できない | ポートが登録されていない | `rdc machine infra set <machine> --tcp-ports ...`を実行し、続けて`rdc machine infra push`を実行します |
| リレー（STUN/TURN）に到達できない | アドレスが起動時にキャッシュされた | DNSやIPの変更の後は、サービスを再作成します |

## 関連ページ

- [ルーティングラベル](/ja/docs/networking-labels)
- [TLS証明書](/ja/docs/networking-tls)
- [DNSとポート](/ja/docs/networking-dns-ports)
- [サービス](/ja/docs/services)
- [マシンのセットアップ](/ja/docs/setup)
