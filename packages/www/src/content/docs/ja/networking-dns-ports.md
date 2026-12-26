---
title: "DNSとポート"
description: "マシンのDNSレコードを作成し、メール、データベース、その他のHTTP以外のサービス向けに、TCPとUDPのポートを転送します。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: ja
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNSとポート

HTTPとHTTPSのトラフィックは、ホスト名でルーティングされるため、DNSがマシンを指している必要があります。それ以外のプロトコルは、マシンごとに登録するTCPまたはUDPのエントリポイントを使います。このページでは、その両方を扱います。

## DNSレコード

`--cf-dns-token`を設定しておくと、`rdc machine infra push`が、Cloudflareにマシンのレコードを作成し、`rdc repo up`が、リポジトリごとのワイルドカードを作成します。IPが変わると、既存のレコードが更新されます。

| レコード | 作成するコマンド | 提供する対象 |
|---|---|---|
| `server-1.example.com`と`*.server-1.example.com` | `rdc machine infra push` | カスタムドメインのルート |
| `*.marketing.server-1.example.com` | `rdc repo up` | 1つのリポジトリの自動ルート |

`rediacc.domain=erp`のようなラベルに必要な、ベースドメインのワイルドカード`*.example.com`は、常に手作業で作成します。

Cloudflareを使わない場合は、同じレコードを、A（IPv4）とAAAA（IPv6）として手動で作成します。各マシンには、自身のIPを指す、独自のレコードがあります。

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCPとUDPのポートを転送する

1. ポートを登録してから、プッシュします。

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   各ポートは、`tcp-<port>`または`udp-<port>`という名前のエントリポイントになります。一覧を変更するたびに、もう一度プッシュしてください。

2. `traefik.tcp.*`または`traefik.udp.*`のラベルを追加します。

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)``は、SNIを送らないプロトコル向けに、すべてのホスト名に一致します。`tls.passthrough=true`は、生のTLS接続を、復号せずに転送します。

データベースをインターネットに公開するのは、リスクがあります。内部にとどめ、アプリケーション経由で接続することをお勧めします。

## 事前に設定されたポート

これらのエントリポイントは、`--tcp-ports`なしでも存在します。IPv4のエントリポイントには`--public-ipv4`が、IPv6のエントリポイントには`--public-ipv6`が必要です。

| ポート | 用途 |
|---|---|
| 80、443 | HTTP（HTTPSへリダイレクト）とHTTPS |
| 3306、5432、6379、27017、11211 | MySQL/MariaDB、PostgreSQL、Redis、MongoDB、Memcached |
| 5672、9092 | RabbitMQ、Kafka |
| 53（UDP） | DNS |
| 10000-10010 | 自動割り当て用の動的な範囲 |

## 関連ページ

- [ネットワーク](/ja/docs/networking)
- [ルーティングラベル](/ja/docs/networking-labels)
- [TLS証明書](/ja/docs/networking-tls)
