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
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# オンプレミスインストール

Rediaccは、アカウントサーバー、Webポータル、CLIの配布を、お客様が管理するインフラ上で動かせます。`rdc server install`は、SSHで到達できるマシンに対して、すべての作業を処理します。マシンのチェック、Rediaccエージェントのセットアップ、DNS、TLS、キーの生成、ライセンス、起動、所有者アカウントです。登録済みのアカウントが必要です（`rdc auth login`）。その後、サーバーは、プランの上限の範囲内で、自身のライセンスを管理します。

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
   | `letsencrypt` | インターネットから、443番のポートに到達できること。Let's Encryptは`--cert-email`のアドレスを受け取りますが、有効期限の通知は送りません。 |
   | `cloudflare` | DNS-01チャレンジ用の`--cf-token` |
   | `byo` | 両方のドメインを対象とする、PEM形式の証明書のための`--tls-cert`と`--tls-key`。`--tls-ca`は、ヘルスチェックが使うCAを指定します。 |

4. リカバリーバンドルを保存します。ターミナルでは、インストールの最後に、署名キーとオブジェクトストアの認証情報が、一度だけ表示されます。ログに記録されることはなく、`--output json`にも含まれません。いつでも、もう一度書き出せます。

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out`は、所有者だけが読める権限でファイルを書き込みます。指定しない場合、バンドルは標準出力に出力されます。`--bws-project <id>`を付けると、キーがBitwarden Secrets Managerのプロジェクトにもコピーされます。付けない場合、キーがマシンの外に出るのは、リカバリーバンドルだけです。

サーバーイメージの既定は、`ghcr.io/rediacc/server:latest`です。`--image`で別の参照を選び、`--image-file`で`docker save`のtarを送り、`--local-image`で、ローカルのDockerから`--image`を保存して送ります。後ろの2つは、マシンからレジストリにアクセスせずに済みます。

## ステータスを確認する

```bash
rdc server status accounts.example.com
```

ステータスには、ヘルス、ティア、証明書、イメージが表示されます。デバイスにそのドメインのインストール記録がない場合は、`--machine`と`--repo`で、対象を指定します。

## パスキーとConfig Storage

[Config Storage](/ja/docs/config-storage)にはパスキーが必要で、ブラウザーは各パスキーをポータルのドメインに結び付けます。サーバーは両方の値を自身の公開アドレスから取得するため、`--domain`を指定したインストールでは追加の設定は不要です。サーバーの`secrets.env`にある2つの変数で上書きできます。

| 変数 | 値 |
|---|---|
| `WEBAUTHN_ORIGIN` | ポータルを開くアドレス（例: `https://accounts.example.com`） |
| `WEBAUTHN_RP_ID` | パスキーを結び付けるドメイン。上記アドレスのホスト、またはその親ドメイン |

機能しない値で上書きすると、サーバーは起動せず、修正すべき値がログに表示されます。IPアドレスや暗号化されていないHTTPでは、ブラウザーはパスキーを利用できません。その場合、サーバーはConfig Storageなしで動作し、理由をログに記録します。

後からドメインを変更すると、既存のパスキーは使えなくなります。メンバーはリカバリーキットでConfig Storageを開き直し、新しいパスキーを追加します。

## 更新

| コンポーネント | コマンド |
|---|---|
| CLI | `rdc update` |
| マシン上のRediaccエージェント | `rdc machine setup <machine>` |
| サーバーイメージとテンプレート | `rdc server upgrade <domain>` |

`rdc server upgrade`は、ロールバックのポイントとしてリポジトリをフォークし、新しいイメージを配置し、組み込みのテンプレートのほうが新しい場合はそれを再適用して、再起動します。インストールと同じく、`--image`、`--image-file`、`--local-image`を受け付けます。

## リモートMCPエンドポイント

サーバーは[リモートMCPエンドポイント](/ja/docs/ai-agents-mcp-remote)も`/mcp`の下でホストします。そのため、エージェントは`mcp.<region>.rediacc.cloud`のアドレスではなく、サーバー自身のドメインの`/mcp/g/<grantId>`に接続します。ここではクラウドと同じハンドラーが、サーバー自身のデータベースを使って動作し、グラントごとに1分あたり60回の呼び出しと5件の同時呼び出しという同じ上限が適用されます。

ツールの呼び出しは、組織が管理するデーモンで実行されます。デーモンは`rdc serve --mode daemon`で起動し、`REDIACC_TOKEN`には所有者または管理者が作成した、`proxy:exec`と`audit:write`スコープのトークンを設定します（[プロキシとエグゼキューター](/ja/docs/proxy-and-executor)を参照）。サーバーは`EXECUTOR_URL`設定を通じて、または1つのインストールで複数の組織を扱う場合は組織に保存されたエグゼキューターのURLを通じて、デーモンに接続します。URLはHTTPSか、ループバックアドレス宛てのHTTPに限られ、保存されたCA証明書でデーモンの証明書をピン留めします。使えるデーモンがない組織には`EXECUTOR_NOT_MAPPED`または`EXECUTOR_ENDPOINT_REFUSED`が返り、他の組織のデーモンに接続されることはありません。コマンドに必要なライセンスは、そのコマンドを呼び出した本人の名前で発行されます。

クラウドとの違いは次のとおりです。

- 経路にCloudflareは入りません。クラウドではWorkerシークレットとして保持するシークレットは、ここではサーバーホスト上の環境変数または設定になるため、Workerシークレットの境界の代わりに、そのホストへのアクセスが境界になります。
- 2つのリクエスト署名キーはプロセスごとにランダムに生成されます。再起動中だったサインインや確認は、あらためて求められます。
- メタデータドキュメントで登録するOAuthクライアントは、サーバーがそのドキュメントを取得できる必要があるため、インターネットに接続できないホストでは登録できません。エージェントのベアラートークンは引き続き使えます。

## 関連ページ

- [オンプレミスのライセンス](/ja/docs/on-premise-licensing)：委任証明書と更新
- [オンプレミスのオフラインとCLI](/ja/docs/on-premise-offline)：エアギャップ環境のインストールと、サーバーからのCLI
- [ライセンスチェーンと委任](/ja/docs/license-chain)
- [リリースチャンネル](/ja/docs/release-channels)
