---
title: "TLS証明書"
description: "Let's Encryptによる自動証明書、ワイルドカードの対象範囲、証明書のリポジトリへのエクスポート、クライアントキャッシュの同期。"
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: ja
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS証明書

証明書は、Let's Encrypt経由で自動的に発行されます。Cloudflareのトークンがある場合はワイルドカード証明書となり、DNS-01チャレンジを使って発行されます。トークンがない場合は、アドレスごとに専用の証明書が発行されます。認証情報は、configごとに一度設定すれば、すべてのマシンで共有されます。更新は、有効期限の約30日前にマシン上で行われ、操作は不要です。

## 発行を設定する

1. 保護したいドメインに対して、`Zone:Zone:Read`と`Zone:DNS:Edit`の権限を持つCloudflareのAPIトークンを作成します。
2. 保存して、設定をプッシュします。

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

トークンがなくても、そのマシンを指すすべてのアドレスでHTTPSが使えます。ただし、Let's Encryptがそのマシンのポート443に到達できることが必要です。ワイルドカード証明書は発行できないため、新しいアドレスごとに専用の証明書が要求され、フォークはWebサービスごとに1枚を要求します。Let's Encryptの上限は、[ドメインごとに週50枚](/ja/docs/limits-networking#https-routes-and-certificates)です。

## 各ルートが受け取るもの

トークンがある場合：

- **自動のルート**は、最初の`rdc repo up`で要求される、リポジトリごとのワイルドカード`*.marketing.server-1.example.com`を使います。
- **フォーク**は、親のワイルドカードを再利用し、新しい要求を引き起こすことはありません。
- **カスタムドメインのルート**（`rediacc.domain`）は、ベースドメインのワイルドカード`*.example.com`を使います。マシン配下の2つ目のアドレスは、`*.server-1.example.com`を使います。
- **`tls.certresolver=letsencrypt`のルート**には、ルートのホスト名からワイルドカードの名前が追加されます。ベースドメインの外にあるホスト名には、その名前だけの証明書が発行されます。

## コンテナー内で証明書を使う

メールサーバーなど、証明書のファイルを自分で読み取るサービスは、ルーティングされるコンテナーに`rediacc.cert_export=true`ラベルを付けて、オプトインします。すると、マシンは、そのリポジトリのTraefikルールに指定されたホストの証明書を、リポジトリのマウントに書き込みます。

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

エクスポートされるのは、そのリポジトリ自身のホストだけなので、あるリポジトリが別のリポジトリの証明書を受け取ることはありません。ファイルは数分ごと、およびルートが変わるたびに更新されます。ディレクトリは、composeファイルから読み取り専用でマウントします。`mail/`などのサブディレクトリにあるcomposeファイルは、親を経由して到達します。

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

`data/tls/<domain>/`が空のままの場合は、次の3点を確認してください。

1. ルーティングされるコンテナーに、`rediacc.cert_export=true`が付いている。
2. ドメインが、そのTraefikの`Host`または`HostSNI`のルールのいずれかに含まれ、発行済みの証明書がある。
3. エクスポートがインストールされている。`rdc machine infra push <machine>`が、プロキシと一緒にインストールします。不安な場合は、もう一度実行してください。

## クライアント側の証明書キャッシュ

CLIは、発行された証明書の圧縮されたコピーを、ベースドメインをキーにして、configに保持します。これにより、複数のマシンで証明書を共有でき、オフラインの一覧としても機能します。

| 操作 | コマンド |
|---|---|
| マシンからプルする | `rdc machine infra tls pull <machine>` |
| マシンにプッシュする | `rdc machine infra tls push <machine>` |
| ステータスの確認中にプルする | `rdc machine status <machine> --sync-certs` |
| キャッシュを表示する | `rdc machine infra tls status` |
| 古いエントリを削除する | `rdc config prune --certs-only` |

`rdc repo up`は、ベースドメインのキャッシュされたコピーが6時間より古い場合に、自動でプルします。`rdc machine infra push`は、キャッシュをマシンに送信し、有効期限が長いほうの証明書が優先されます。プルのたびに、古い自動ルートのエントリと、7日を超えて期限切れの証明書が削除されます。

## 関連ページ

- [ネットワーク](/ja/docs/networking)
- [ルーティングラベル](/ja/docs/networking-labels)
- [DNSとポート](/ja/docs/networking-dns-ports)
- [マシンのセットアップ](/ja/docs/setup#infrastructure-configuration)
