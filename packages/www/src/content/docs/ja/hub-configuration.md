---
title: "Hubの設定"
description: "ラベルでHub環境を設定します。ルート、コンテナーテンプレート、ユーザーごとのDocker、制限、フック、アイドルのタイムアウト、エフェメラルモード。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ja
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hubの設定

Hubの動作は、すべてHubサービスのラベルで設定します。シークレットは、ラベルではなく`hub/.env`に置きます。インストールについては、[Hub](/ja/docs/hub)を参照してください。

## ルート

`rediacc.hub.route.<prefix>=<port>`は、`<prefix>.<domain>`を、ユーザーのコンテナーのポートに対応づけます。

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

各プレフィックスには、Hubのポートを指すTraefikルーターも必要です。

## コンテナーテンプレート

| ラベル | 意味 | 既定値 |
|---|---|---|
| `rediacc.hub.image` | コンテナーイメージ | `--container-image`フラグ |
| `rediacc.hub.command` | 起動コマンド。`bash -c`互換 | なし |
| `rediacc.hub.user` | コンテナーのユーザー。rootでないユーザーを推奨 | `vscode` |
| `rediacc.hub.workspace` | ワークスペースのマウントポイント | `/workspace` |
| `rediacc.hub.shm_size` | 共有メモリ（バイト） | 1 GB |
| `rediacc.hub.docker` | `per-user`にすると、各ユーザーに専用のDockerデーモンを割り当てます | なし |

コマンドでは、コンテナー自身のアドレスとして`__SERVICE_IP__`（または`${SERVICE_IP}`）を使えます。`__`の形式は、composeによる早すぎる展開を避けられます。

## ユーザーごとのDocker

`rediacc.hub.docker=per-user`にすると、各ユーザーに専用の`dockerd`が割り当てられ、そのユーザーのコンテナー内で`/var/run/docker.sock`として利用できます。ユーザーは、特権コンテナーやDocker-in-Dockerなしで、`docker build`や`docker run`を実行でき、ほかのユーザーのコンテナーやイメージは見えません。data-rootはセッション間で保持されるため、キャッシュされたイメージは、アイドルのタイムアウトの後も残っています。

## 制限

| ラベル | 例 | 適用対象 |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%`（2コア） | コンテナーとユーザーのデーモン |
| `rediacc.hub.limits.memory` | `8G` | コンテナーとユーザーのデーモン |

## 複数のテンプレート

ユーザーは、サインイン時に`https://code.example.com/_hub/login?template=python`でテンプレートを選びます。後のサインインでテンプレートを変更すると、コンテナーが再構築されます。テンプレートは`rediacc.hub.templates.<name>.<field>`で定義し、フィールドは`image`、`command`、`user`です。`rediacc.hub.template`で、既定のテンプレートを指定します。

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

フラットな`rediacc.hub.image`と`rediacc.hub.command`のラベルは、暗黙の既定テンプレートを定義します。

## ライフサイクルフック

フックは、コンテナーの中で、コンテナーのユーザーとして実行されます。

| ラベル | 実行されるタイミング |
|---|---|
| `rediacc.hub.hook.on_create` | コンテナーが作成された後。アイドルのタイムアウトの後も含みます |
| `rediacc.hub.hook.checkpoint.pre_dump` | このバージョンでは呼び出されません |
| `rediacc.hub.hook.checkpoint.post_restore` | このバージョンでは呼び出されません |

## アイドルのタイムアウト

コンテナーが`--idle-timeout`より長くアイドル状態になると、Hubはそのコンテナーを削除し、ユーザーのデーモンを停止します。エフェメラルモードを除き、ワークスペースとホームフォルダーは残ります。次にアクセスすると新しいコンテナーが作成されます。ワークスペースとホームフォルダー内のファイルはそのままあります。実行中だったプログラム、ターミナルのセッション、コンテナー内のそれ以外の場所にインストールしたものは、残っていません。`--idle-timeout=0`にすると、コンテナーは無期限に動き続けます。

`--checkpoint`とラベル`rediacc.hub.checkpoint`は、このバージョンでは効果がありません。

## エフェメラルモード

`rediacc.hub.mode=ephemeral`にすると、デモ、トレーニング、CI向けに、新しいコンテナーが作成されるたびにクリーンな環境が得られます。ワークスペースはRAM上にあり、永続するホームフォルダーはなく、すべてのファイルはコンテナーとともに消えます。既定の`persistent`は、ワークスペースとホームフォルダーを保持します。

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hub OAuth](/ja/docs/hub-oauth)
- [Hubの運用](/ja/docs/hub-operations)
