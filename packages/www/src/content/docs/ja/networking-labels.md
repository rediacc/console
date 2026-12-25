---
title: "ルーティングラベル"
description: "自動のrediaccラベル、カスタムドメイン、Traefikのラベル、ミドルウェアで、コンテナーにトラフィックをルーティングします。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: ja
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# ルーティングラベル

`docker-compose.yml`のDockerラベルは、プロキシがコンテナーへどうルーティングするかを指示します。`rediacc.*`ラベルは自動的に注入され、`traefik.*`ラベルは、カスタムドメイン、TLS、ミドルウェアのために手作業で追加します。ルーティングのモデルについては、[ネットワーク](/ja/docs/networking)を参照してください。

## 自動のラベル

`renet compose`が、これらのラベルを注入します。手作業で書くことはありません。

| ラベル | 意味 |
|---|---|
| `rediacc.service_name` | サービスのID |
| `rediacc.service_ip` | 割り当てられたサービスアドレス |
| `rediacc.network_id` | リポジトリの環境の識別子 |
| `rediacc.repo_name` | リポジトリ名 |
| `rediacc.tcp_ports`、`rediacc.udp_ports` | サービスがリッスンしているポート |

これらのラベルだけを持つコンテナーには、インターネットからのルートは割り当てられません。データベースやキャッシュなどの内部サービスは、この状態のままにしてください。サービスに自動のHTTPSルートを割り当てるには、そのHTTPポートを指定した`rediacc.service_port`ラベルを追加します。

## 1つのラベルでカスタムドメイン

`rediacc.domain`は、Traefikのルールを書かずに、ドメインを設定します。ドットを含まない値は短い名前として扱われ、マシンのベースドメインが付加されます。ドットを含む値は、そのまま使われます。

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

マシン名が設定されている場合、サービスには2つのルートが割り当てられます。`cloud.example.com`と`cloud.server-1.example.com`です。

## Traefikのラベル

`traefik.enable=true`は、プロキシに、自動のルートではなく、コンテナー自身のルールを使うよう指示します。構文は、標準的な[Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/)です。

| ラベル | 用途 |
|---|---|
| `traefik.http.routers.<name>.rule` | ルーティングのルール。通常は``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure`（IPv4でのHTTPS）と`websecure-v6`（IPv6でのHTTPS） |
| `traefik.http.routers.<name>.tls.certresolver` | 自動証明書用の`letsencrypt` |
| `traefik.http.services.<name>.loadbalancer.server.port` | アプリケーションが、コンテナー内でリッスンしているポート |

`<name>`は任意の識別子で、1つのルートのラベル間で一貫している必要があります。

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

パブリックなHTTPSのルートには、先にマシンのインフラ設定が必要です。[TLS証明書](/ja/docs/networking-tls)と[DNSとポート](/ja/docs/networking-dns-ports)を参照してください。

## ミドルウェア

ミドルウェアは、リクエストとレスポンスを変更します。ラベルで宣言し、ルーターに関連付けます。

HSTSを有効にする：

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

大きなアップロードを許可する（ここでは512 MB）：

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

複数のミドルウェアは、カンマでつなげます：`traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`。そのほかのミドルウェアは、[Traefikのミドルウェアのリファレンス](https://doc.traefik.io/traefik/middlewares/overview/)にあります。

## 関連ページ

- [ネットワーク](/ja/docs/networking)
- [TLS証明書](/ja/docs/networking-tls)
- [DNSとポート](/ja/docs/networking-dns-ports)
