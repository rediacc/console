---
title: "トラブルシューティング：Docker"
description: "誤ったDockerデーモン上のコンテナー、ネットワークのないコンテナー、renetのアップグレード後に失敗するリポジトリのデーモンの対処。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ja
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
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

リポジトリのシェルで、素の`docker run`で起動したコンテナーには、ルーティング可能なネットワークがないため、`apt update`、`pip install`、`curl`は、DNSで失敗します。これは意図的な動作です。リポジトリは互いに分離されており、サービスは、`renet compose`を通じてホストネットワーキングを使います。1回限りのコンテナーには、`--network host`を追加します。

```bash
docker run --rm --network host -it ubuntu bash
```

本番のサービスには、Rediaccfileを使います（[サービス](/ja/docs/services)）。

## renetのアップグレード後にデーモンが失敗する

リポジトリのDockerの設定は、起動のたびに再生成されるため、移行は必要ありません。マシン上でデーモンのサービスを再起動し、それでも失敗する場合は、ジャーナルを読みます。

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

ネットワークIDは、`rdc repo status my-app@server-1`に表示されます。

## 関連ページ

- [トラブルシューティング](/ja/docs/troubleshooting)
- [サービス](/ja/docs/services)
