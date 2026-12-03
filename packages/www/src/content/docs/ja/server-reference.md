---
title: "サーバーリファレンス"
description: "Rediaccのサーバーで直接作業するための、ディレクトリ構成、systemdサービス、日常のワークフロー。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ja
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# サーバーリファレンス

このページでは、SSHで見たRediaccのサーバーの姿を説明します。ファイルの置き場所、動作しているサービス、よくある作業の進め方です。ほとんどの作業は、ワークステーションから`rdc`で行います。サーバーへの直接のアクセスは、デバッグのためのものです。アーキテクチャについては[アーキテクチャ](/ja/docs/architecture)を、2つのツールの違いについては[rdcとrenetの違い](/ja/docs/rdc-vs-renet)を参照してください。

## ディレクトリ構成

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}`は、リポジトリのネットワークIDで、`renet list repositories`で表示されます。

## systemdサービス

各リポジトリには、次のユニットがあります。

| ユニット | 用途 |
|---|---|
| `rediacc-docker-{id}.service`と`.socket` | 分離されたDockerデーモンとそのソケット |
| `rediacc-loopback-{id}.service` | ループバックIPのエイリアス |
| `rediacc-k3s-{id}.service` | クラスターノード（クラスターのホストのみ） |

すべてのリポジトリで共有されるもの：

| ユニット | 用途 |
|---|---|
| `rediacc-router.service` | ルートの検出 |
| `rediacc-autostart.service` | 起動時にリポジトリをマウントします |
| `rediacc-autostart-reconcile.timer` | 数分ごとに、停止したautostartリポジトリを再起動します |

## よくある作業

`renet`のコマンドはすべて、root権限が必要です。`renet compose`と`renet docker`は、引数を渡す前に`--`が必要です。

### コンテナーでコマンドを実行する

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### 設定の変更後にサービスを再作成する

`docker-compose.yml`があるディレクトリから実行します。

```bash
sudo renet compose -- up -d
```

変更されたコンテナーが再作成されます。

### コンテナーを実行しているデーモンを調べる

```bash
renet list containers
```

同じDockerソケットには、`DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`で直接到達できます。

### リポジトリを作成して起動する

1. 作成します。リポジトリは、既定で暗号化されます。

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. `docker-compose.yml`、`Rediaccfile`、`.rediacc.json`を、マウントに追加します。
3. 起動します。

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## ヒント

- composeは、`docker-compose.yml`があるディレクトリから実行します。
- デプロイ後に、`.rediacc.json`のスロットの割り当てを変更しないでください。
- 従来の`/var/run/`ではなく、`/run/rediacc/...`のソケットパスを使います。
- ときどき`renet prune --dry-run`を実行して、孤立したネットワークとIPを見つけます。
- リスクのある変更の前に、バックアップのスナップショットを取ります（`rdc backup snapshot`）。
- リポジトリのパスワードを失うと、そのデータを失います。

## 関連ページ

- [サーバーリファレンス：コマンド](/ja/docs/server-reference-commands)
- [サーバーリファレンス：ストレージ](/ja/docs/server-reference-storage)
- [ネットワーク](/ja/docs/networking)
- [Hub](/ja/docs/hub)
