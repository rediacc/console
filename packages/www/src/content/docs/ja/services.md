---
title: "サービス"
description: "Rediaccfileでコンテナー化されたサービスをデプロイして管理します。起動、停止、一括操作、すべてのサービスが従うcomposeのルール。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: ja
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# サービス

サービスは、リポジトリが実行するコンテナーです。リポジトリ内のBashスクリプトである**Rediaccfile**が、その起動と停止の方法を定義し、マシン上のRediaccエージェントのコマンドである`renet compose`が、リポジトリ専用のDockerデーモンで実行します。

## Rediaccfile

Rediaccfileの名前は`Rediaccfile`または`rediaccfile`で、リポジトリのルート、または1階層目のサブディレクトリに置きます。隠しディレクトリはスキップされます。ファイルは`source`で読み込まれるため、その関数は1つのシェルを共有し、エクスポートされた環境が見えます。

| 関数 | 実行されるタイミング | 失敗した場合 |
|---|---|---|
| `up()` | リポジトリが起動するとき | ルートでの失敗は、すべてを止めます。サブディレクトリでの失敗は、ログに記録され、残りは続行されます |
| `down()` | リポジトリが停止するとき | ベストエフォート：すべてのRediaccfileが試されます |
| `health()` | ヘルスチェックが実行されるとき | 終了コード`0`はok、`1`は警告、`2`はエラー、`75`はまだウォームアップ中 |
| `repair()` | `rdc repo repair` | 自身の`health()`が報告したものを修正します |

すべての関数は、任意です。最小限のファイル：

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

`docker compose`ではなく、`renet compose --`を使ってください。ホストネットワーキングを適用し、IPを割り当て、プロキシに必要なラベルを追加します。素の`docker compose`は、拒否されます。`sudo docker`も使わないでください。`sudo`は`DOCKER_HOST`を落とすため、Rediaccがブロックします。

### 順序と構成

`up`は、ルートを先に、続いてサブディレクトリをAからZの順に実行します。`down`は、サブディレクトリをZからAの順に、続いてルートを実行します。独立したサービスのグループには、それぞれ、独自のRediaccfileとcomposeファイルを持つ、サブディレクトリを用意します。

### 環境

| 変数 | 説明 |
|---|---|
| `REDIACC_WORKING_DIR` | リポジトリのマウントパス |
| `REDIACC_REPOSITORY` | リポジトリのGUID |
| `REDIACC_NETWORK_ID` | リポジトリの分離された環境の識別子 |
| `DOCKER_HOST` | リポジトリ自身のDockerデーモン |
| `{SERVICE}_IP` | `POSTGRES_IP`のような、各サービスのアドレス |

ヘルス、修復、タイムアウト、シャットダウンの動作は、[Rediaccfileのライフサイクル](/ja/docs/services-lifecycle)にあります。

## 起動と停止

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up`は、必要に応じてリポジトリをマウントし、そのDockerデーモンを起動し、composeファイルからサービスマップを生成して、すべてのRediaccfileの`up()`を実行します。その後、出力に、各サービスのプロキシのルートが一覧表示され、カスタムドメインは、主要なURLとして表示されます。

| フラグ | 対象 | 説明 |
|---|---|---|
| `--no-start` | `up` | `up()`を実行せずに、マウントして準備します |
| `--no-wait` | `up` | コンテナーが起動した時点で戻ります。ヘルスチェックはバックグラウンドで完了します |
| `--unmount` | `down` | Dockerデーモンも停止し、リポジトリをアンマウントします |
| `--skip-router-restart` | 両方 | プロキシのルートを更新しません |

`up()`の後、各HTTPサービスは、接続を受け付けるまでプローブされるため、最初のリクエストがプロキシの502に遭遇することはありません。プローブは15秒で諦め、`--no-wait`で省略できます。

## 一括操作

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all`は、フォークも停止します。`up --all`は、`--include-forks`を付けた場合にのみフォークを起動し、対象外にしたフォークは、それぞれの名前を起動用のコマンドとともに示します。

| フラグ | 説明 |
|---|---|
| `--include-forks` | `up`のみ：フォークも起動します |
| `--dry-run` | 実行される内容を表示します |
| `--parallel` | `up`のみ：操作を並列で実行します |
| `--concurrency <n>` | `up`のみ：同時に実行する操作の最大数（既定は3） |

## composeのシークレット

実際の認証情報は、フォークが引き継ぐため、リポジトリ内のcomposeファイルや`.env`ファイルに含めないでください。[リポジトリのシークレット](/ja/docs/repositories-secrets)は、デプロイ時に注入され、フォークにコピーされません。

## 関連ページ

- [Rediaccfileのライフサイクル](/ja/docs/services-lifecycle)：ヘルス、修復、タイムアウト
- [権限とケーパビリティ](/ja/docs/services-privileges)
- [サービスのネットワーク](/ja/docs/services-networking)
- [起動時の自動起動](/ja/docs/services-autostart)
- [ネットワーク](/ja/docs/networking)と[CLIとサーバーエージェント](/ja/docs/cli-and-server-agent)
