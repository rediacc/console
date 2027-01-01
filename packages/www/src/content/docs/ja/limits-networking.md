---
title: "ポート、ルート、証明書"
description: "Rediaccが開くポート、追加で公開する方法、HTTPSのルートと証明書の制限。"
category: "Reference"
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: ja
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# ポート、ルート、証明書

マシンは、`rdc machine infra set <machine> --public-ipv4 <ip>`でパブリックIPを設定するまで、ポートを一切開きません。その後は、決まった少数のポートだけが開き、それ以外は、要求があるまで閉じたままです。

## 既定で開いているポート

| ポート | プロトコル | 用途 |
|---|---|---|
| 80 | TCP | HTTP。Traefikが処理します |
| 443 | TCP | HTTPS。Traefikが処理します |
| 10000-10010 | TCP | Rediaccが管理するTCP転送の範囲 |

80番と443番のポートは、生のTCPポートとは異なります。リバースプロキシは、すべてのリクエストを、明示的なルーティングテーブルと照らし合わせます。設定されたサービスのないドメインへのリクエストは、404になり、アプリケーションのコードには届きません。

## 別のポートを開く

データベース、キャッシュ、メッセージブローカー、DNS、メールのポートは、既定で閉じています。1つのサービスからポートを公開するには、composeファイルにラベルを追加します。

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

マシン上のすべてのサービスにポートを開くには、次のようにします。

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

データベースやキャッシュのポートは、外部に公開しないでください。Webサービスは自動的なHTTPSルートを使い、ストレージサービスは内部にとどめます。

## HTTPSのルートと証明書

`rediacc.service_port`ラベルを持つ各サービスには、HTTPSのルートが自動的に1つ割り当てられます。ルートの数は、リポジトリのサービス数の上限である61だけで制限されます。

証明書はLet's Encryptから発行されます。Let's Encryptが新規に発行するのは、登録ドメインごとに週50枚までです。この上限にどれだけ早く達するかは、[Cloudflareのトークン](/ja/docs/networking-tls#configure-issuance)の有無で変わります。

- **トークンがある場合**、各リポジトリは初回のデプロイ時にワイルドカード証明書を1つ取得し、そのフォークもそれを使います。1つのドメインの下で週に50個の新しいリポジトリを作成すると、上限に達します。
- **トークンがない場合**、アドレスごとに専用の証明書が発行されるため、新しいフォークはWebサービスごとに1枚を要求します。週に50個の新しいアドレスができると、上限に達します。

## 関連ページ

- [ネットワーク](/ja/docs/networking)
- [制限とクォータ](/ja/docs/limits)
