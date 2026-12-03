---
title: "オンプレミスのオフラインとCLI"
description: "エアギャップ環境のマシンにサーバーをインストールし、オンプレミスサーバーからCLIをインストールして更新します。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: ja
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# オンプレミスのオフラインとCLI

エアギャップ環境のマシンは、別の場所で作成した署名付きのバンドルからインストールします。サーバーが動き出したら、サーバーからCLIをインストールし、サーバーから更新するよう設定できます。標準のインストールについては、[オンプレミスインストール](/ja/docs/on-premise)を参照してください。

## エアギャップ環境のマシンにインストールする

1. インターネットに接続できるマシンで、バンドルを作成します。

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   コマンドは、署名者のフィンガープリントを表示します。バンドルとは別の経路で、エアギャップ環境の側に持ち込みます。

2. バンドルを、そのマシンに到達できるワークステーションに移し、インストールを開始します。

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   インストールは、バンドルを検証し、上流には何も呼び出さず、ライセンスの手順で止まります。証明書のリクエストファイルが書き出されます。オフラインで使えるのは、`--tls byo`だけです。

3. オンラインでログイン済みのマシンで、証明書を発行します。

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. 手順2のインストールを、`--cert cert.json`を付けて再実行します。

アップグレードも同じ方法で、`rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`で行います。

## サーバーからCLIをインストールする

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

このスクリプトは、サーバーからCLIをダウンロードし、サーバーから更新チャンネルを読み取って、それを指す既定のconfigを書き込みます。その後は、`rdc update`がサーバーを確認します。チャンネルの変数は不要です。

インターネットにアクセスできない場合は、更新が公開CDNではなくサーバーから行われるよう、リリースの場所も設定します。

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## 複数のサーバーを使う

名前付きのconfigで、環境を分けられます。各configは、独自のアカウントサーバーのURLとAPIトークンを保存するため、configを切り替えると、コンテキスト全体が切り替わります。

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## 変数

| 変数 | 使用元 | 用途 |
|---|---|---|
| `REDIACC_SERVER_URL` | インストールスクリプト | アカウントサーバーのURL |
| `REDIACC_RELEASES_URL` | インストールスクリプト、アップデーター | リリースのエンドポイント。既定：`https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | インストールスクリプト | サーバーから検出された更新チャンネルを上書きします |
| `REDIACC_ACCOUNT_SERVER` | CLI | すべてのコマンドで、アカウントサーバーを上書きします |
| `REDIACC_UPDATE_CHANNEL` | CLI | `rdc update`のチャンネルを上書きします |

CLIは、サーバーの暗号化の公開鍵、サポートされるCLIの最小バージョン、更新チャンネルを、サーバー自身から取得するため、必要なのはサーバーのURLだけです。

## 関連ページ

- [オンプレミスインストール](/ja/docs/on-premise)
- [オンプレミスのライセンス](/ja/docs/on-premise-licensing)
- [リリースチャンネル](/ja/docs/release-channels)
