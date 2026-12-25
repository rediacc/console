---
title: "トラブルシューティング：Docker"
description: "誤ったDockerデーモン上のコンテナー、ネットワークのないコンテナー、Rediaccエージェントのアップグレード後に失敗するリポジトリのデーモンの対処。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ja
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# トラブルシューティング：Docker

各リポジトリは、ホストやほかのリポジトリから分離された、独自のDockerデーモンで動作します。Dockerに関する意外な動作の多くは、誤ったデーモンに接続していること、またはその分離に起因します。

## Dockerのコマンドが誤ったデーモンを使う

各リポジトリには、独自のDockerデーモンがあります。Dockerのコマンドは、適切なデーモンを選択する、リポジトリのシェルを通じて実行します。

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

ホスト自身のDockerに表示されるコンテナーは、通常、Rediaccfileの`sudo docker`が原因です。`sudo`は、リポジトリのデーモンを選択する環境を落とすため、Rediaccはその呼び出しをブロックします。`sudo`を取り除いてください。Rediaccfileの関数は、必要な権限で、すでに実行されています。

## `docker run`の中にネットワークがない

リポジトリのシェルで、素の`docker run`で起動したコンテナーには、ルーティング可能なネットワークがないため、`apt update`、`pip install`、`curl`は、DNSで失敗します。これは意図的な動作です。リポジトリは互いに分離されており、`renet compose`で起動したサービスには、それぞれ専用のアドレスが割り当てられます。1回限りのコンテナーには、`--network host`を追加します。

```bash
docker run --rm --network host -it ubuntu bash
```

本番のサービスには、Rediaccfileを使います（[サービス](/ja/docs/services)）。

## Rediaccエージェントのアップグレード後にデーモンが失敗する

リポジトリのDockerの設定は、起動のたびに作り直されるため、移行は必要ありません。リポジトリのデーモンを、1リポジトリずつ、インストール済みのバージョンで再起動します。これにより、各リポジトリのコンテナーも再起動されます。

```bash
rdc machine restart-services server-1 --include-docker
```

それでも1つのリポジトリが失敗する場合は、そのリポジトリを停止して起動し直し、マシンの検出結果を確認します。

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## 関連ページ

- [トラブルシューティング](/ja/docs/troubleshooting)
- [サービス](/ja/docs/services)
