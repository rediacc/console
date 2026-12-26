---
title: "サーバーリファレンス"
description: "リポジトリのファイルの場所、リポジトリを動かし続けるバックグラウンドサービス、Rediaccサーバーでのよくある作業。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ja
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# サーバーリファレンス

このページでは、普段の`rdc`コマンドだけでは足りない作業のために、Rediaccサーバーが提供するものを説明します。リポジトリのファイルの場所、リポジトリを動かし続けるもの、よくある作業の進め方です。ほとんどの作業は、ワークステーションから`rdc`で行います。全体の設計については[アーキテクチャ](/ja/docs/architecture)を、Rediaccを構成する2つの部分については[CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)を参照してください。

## ディレクトリ構成

データストアは、マシン上のすべてのリポジトリを保持し、既定では`/mnt/rediacc`にあります。リポジトリのファイルはマウント中にだけ読み取れ、`rdc term connect my-app`で開いたシェルはその中から始まります。各サービスには、専用のディレクトリがあります。

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Dockerのイメージ、ボリューム、コンテナーのデータもリポジトリの中に保存されるため、リポジトリと一緒に暗号化され、バックアップやフォークにもそのまま含まれます。

## systemdサービス

Rediaccエージェントは、マシン上でバックグラウンドサービスとして動作し、通常の運用では手をかける必要はありません。これらのサービスは次のことを行います。

- マウントされたリポジトリごとに、分離されたDockerデーモンを1つ動かします。
- リバースプロキシのルートを、実行中のコンテナーと同期させます。
- 起動時にautostartのリポジトリをマウントし、数分ごとに、停止したautostartのリポジトリを再起動します。

`rdc machine status server-1`でこれらを確認でき、`rdc machine health server-1`は動作していないサービスを報告します。アップグレード後は、`rdc machine restart-services server-1`で新しいバージョンに切り替えます。[起動時の自動起動](/ja/docs/services-autostart)を参照してください。

## よくある作業

### コンテナーでコマンドを実行する

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### 設定の変更後にサービスを再作成する

ワークステーションから、もう一度`rdc repo up`を実行します。

```bash
rdc repo up my-app
```

変更されたコンテナーが再作成されます。リポジトリのシェルの中で、`docker-compose.yml`があるディレクトリから`renet compose -- up -d`を実行すると、1つのサービスについて同じことができます。

### コンテナーを実行しているデーモンを調べる

```bash
rdc machine status server-1
```

レポートには、各リポジトリとそのコンテナーが一覧表示されます。`rdc repo status my-app`を使うと、1つのリポジトリに絞り込めます。

### リポジトリを作成して起動する

1. 作成します。リポジトリは、既定で暗号化されます。

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. `docker-compose.yml`と`Rediaccfile`を、リポジトリに追加します。
3. 起動します。

   ```bash
   rdc repo up my-app
   ```

## ヒント

- composeは、`docker-compose.yml`があるディレクトリから実行します。
- デプロイ後に、`.rediacc.json`にあるサービスのアドレススロットを変更しないでください。
- ときどき`rdc machine prune server-1 --dry-run`を実行して、残っているリソースを見つけます。
- リスクのある変更の前に、バックアップのスナップショットを取ります（`rdc backup snapshot`）。
- リポジトリのパスワードを失うと、そのデータを失います。

## 関連ページ

- [サーバーリファレンス：コマンド](/ja/docs/server-reference-commands)
- [サーバーリファレンス：ストレージ](/ja/docs/server-reference-storage)
- [ネットワーク](/ja/docs/networking)
- [Hub](/ja/docs/hub)
