---
title: "Hubの設定"
description: "ラベルでHub環境を設定します。ルート、コンテナーテンプレート、ユーザーごとのDocker、制限、フック、チェックポイント、エフェメラルモード。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ja
sourceHash: "04a64f2a1b7f01d3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

コマンドでは、コンテナーのループバックIPとして`__SERVICE_IP__`（または`${SERVICE_IP}`）を使えます。`__`の形式は、composeによる早すぎる展開を避けられます。

## ユーザーごとのDocker

`rediacc.hub.docker=per-user`にすると、各ユーザーに専用の`dockerd`が割り当てられ、そのユーザーのコンテナー内で`/var/run/docker.sock`として利用できます。ユーザーは、特権コンテナーやDocker-in-Dockerなしで、`docker build`や`docker run`を実行でき、ほかのユーザーのコンテナーやイメージは見えません。data-rootはセッション間で保持されるため、キャッシュされたイメージは、アイドル時のチェックポイントを越えて残ります。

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
| `rediacc.hub.hook.on_create` | コンテナーが最初に作成された後 |
| `rediacc.hub.hook.checkpoint.pre_dump` | チェックポイントの前。チェックポイントできないプロセス（Xサーバー、dbus）を停止するため |
| `rediacc.hub.hook.checkpoint.post_restore` | リストアの後。それらを再起動するため |

## チェックポイントとアイドルのタイムアウト

Hubを、`--checkpoint`と、0以外の`--idle-timeout`で起動します。すると、アイドル状態のコンテナーがチェックポイントされ、ユーザーのデーモンが停止します。次回のサインインで、開いていたファイル、プロセス、ターミナルのセッションが数秒で復元されます。1人のユーザーでチェックポイントが3回連続で失敗すると、Hubは、そのユーザーのコンテナーを停止して再作成する方法に切り替えます。`--idle-timeout=0`にすると、コンテナーは無期限に動き続けます。

## エフェメラルモード

`rediacc.hub.mode=ephemeral`にすると、デモ、トレーニング、CI向けに、サインインのたびにクリーンな環境が得られます。ワークスペースはRAM上にあり、停止するとコンテナーは削除されます。既定の`persistent`は、ワークスペースを保持します。

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hub OAuth](/ja/docs/hub-oauth)
- [Hubの運用](/ja/docs/hub-operations)
