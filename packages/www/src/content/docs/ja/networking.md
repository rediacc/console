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
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# ネットワーク

すべてのリポジトリは、独自のプライベートなアドレス範囲を持つ、分離された専用のDockerデーモンで動作します。マシン上のリバースプロキシは、ラベルから稼働中のコンテナーを検出し、TLSやTCP/UDPの転送を含めて、インターネットからのトラフィックをそこへルーティングします。このページでは、モデルと、完全なデプロイを説明します。詳細は、子ページにあります。

サービスがどのようにアドレスを取得するか、また`.rediacc.json`のスロットの仕組みについては、[サービス](/ja/docs/services-networking)を参照してください。

## ネットワークの分離

分離は自動で行われ、Linuxカーネル6.1以降が必要です。

- サービスは、通常どおり`0.0.0.0`または`127.0.0.1`にバインドします。それでも各サービスは、割り当てられた自身のアドレスで動作します。
- リポジトリが別のリポジトリのサービスに到達することはありません。フォークも同じように扱われます。フォークが親のアドレスに接続すると、フォーク自身のサービスに届くため、フォークが親に触れることはありません（[制限](/ja/docs/limits)を参照）。

## ルーティングの仕組み

各マシン上のTraefikリバースプロキシは、すべてのリポジトリの稼働中のコンテナーを数秒以内に検出し、そのラベルを読み取って、結果を適用します。HTTP/HTTPSのルーティング、TLSの終端、TCP/UDPの転送です。

`rediacc.service_port`ラベルを持ち、`renet compose`で起動したコンテナーは、プロキシを手動で設定しなくても、ルーティングできるようになります。マシンのRediaccエージェントを更新しても、トラフィックは中断されません。プロキシは最後に把握した設定で提供し続け、アプリケーションのコンテナーにも触れません。

ルーティングを制御するラベルには、2つの層があります。

- **`rediacc.*`ラベル**は自動的に注入されます。さらに`rediacc.service_port`を設定したサービスには、自動のルート`{service}.{repo}.{machine}.{baseDomain}`が割り当てられます。フォークには、`{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`が割り当てられます。Cloudflareのトークンがある場合、フォークは親のワイルドカード証明書を使います。トークンがない場合は、アドレスごとに[専用の証明書](/ja/docs/networking-tls)が発行されます。
- **`traefik.*`ラベル**は、カスタムドメイン、TLS、エントリポイントのために、composeファイルに書きます。

両方の層については、[ルーティングラベル](/ja/docs/networking-labels)を参照してください。

## Webアプリケーションをデプロイする

ここでは、TLSつきで`app.example.com`にアプリをデプロイします。データベースにはTraefikのラベルがなく、内部にとどまります。

1. マシンを一度だけ設定します（[マシンのセットアップ](/ja/docs/setup#infrastructure-configuration)）。

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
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

マシン上のRediaccエージェントが、プロキシの状態、ルート、その正常性を報告します。ワークステーションからは次のとおりです。

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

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
