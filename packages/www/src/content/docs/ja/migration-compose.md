---
title: "Composeファイルの移行"
description: "docker-compose.ymlをRediaccのリポジトリ向けに調整します。ホストネットワーキング、サービス名、自動バインド。"
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: ja
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Composeファイルの移行

すべてのリポジトリは、独自のDockerデーモンで動作し、その各サービスは、それぞれ独自のアドレスを持ちます。通常のDocker向けに書かれたcomposeファイルは、サービスを起動するRediaccエージェントのコマンドである`renet compose`で動かす前に、いくつかの削除が必要です。追加するものはありません。

`rdc repo import-check`は、リポジトリが適用するルールに照らして、composeファイルに必要な変更を一覧にします。[先にアプリを確認する](/ja/docs/migration#check-the-app-first)を参照してください。

## 変更前と変更後

従来のファイル：

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

リポジトリ用のファイル：

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## 変わること

1. **`ports:`のマッピングを削除します。** ホストネットワーキングでは無視されます。サービスをHTTPで公開するには、`rediacc.service_port`ラベルを追加します。TCPとUDPの転送には、`rediacc.tcp_ports`と`rediacc.udp_ports`を使います。
2. **`network_mode`を削除します。** `renet compose`は、すべてのサービスにホストネットワーキングを設定します。
3. **再起動ポリシーはそのままにします。** 自動的に処理され、停止したコンテナーはウォッチドッグが復旧します。
4. **サービス名で接続します。** 各サービス名は、リポジトリ内で正しいアドレスに解決されます。たとえば、`postgres`や`redis`です。接続文字列に生のIPを書くと、特にデータベースや設定ファイルに保存されたものは、フォークの分離を壊します。名前は、すべてのフォークで正しく解決されます。
5. **バインドは変更しません。** サービスは`0.0.0.0`または`localhost`でリッスンでき、それでもサービス自身のアドレスで動作します。リポジトリ間でポートが競合することはありません。

サービスのアドレスは、`{SERVICE}_IP`としても利用できます。サービス名を大文字にし、ハイフンをアンダースコアに置き換えたものです。サービス`listmonk-app`は、`LISTMONK_APP_IP`になります。これに明示的にバインドするかどうかは任意です。

## ブロックされる設定

`privileged: true`、`pid: host`、`ipc: host`、システムパスへのホストのバインドマウントは、拒否されます。`rediacc.service_ip`のように`renet compose`が注入するラベルは、設定しないでください。手作業で設定するラベルは、[ルーティングラベル](/ja/docs/networking-labels)に一覧があります。

## 結果を確認する

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

サービスが正しく動作しない場合は、`docker compose`ではなく、`renet compose`で起動されたことを確認してください。

## 関連ページ

- [移行ガイド](/ja/docs/migration)
- [サービス](/ja/docs/services-networking)：アドレスの割り当て
- [ネットワーク](/ja/docs/networking)：ルートとドメイン
- [Rediaccのルール](/ja/docs/rules-of-rediacc)
