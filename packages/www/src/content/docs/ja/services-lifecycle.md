---
title: "Rediaccfileのライフサイクル"
description: "Rediaccfileの関数のための、ヘルスチェック、修復のクラス、タイムアウト、シャットダウンの順序。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: ja
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rediaccfileのライフサイクル

`up()`と`down()`のほかに、Rediaccfileは、リポジトリのヘルスを報告し、修復することもできます。各関数には時間制限があり、`down()`は、コンテナーが停止する前に、必ず完了できます。基本は、[サービス](/ja/docs/services)にあります。

## ヘルス

`health()`は、リポジトリ自身の状態を、終了コードで報告します。`0`はok、`1`は警告、`2`はエラー、`75`はまだウォームアップ中（警告）です。`rdc repo health`、`rdc machine health`、デプロイのヘルスゲートで実行されます。

- すべてのRediaccfileの`health()`が実行され、最も悪いレベルが採用されます。
- どのRediaccfileも`health()`を定義していないリポジトリは、no checkと報告され、正常とは報告されません。
- タイムアウトは、`rdc repo health`と`rdc machine health`ではエラーです。デプロイのヘルスゲートは、それをまだウォームアップ中として扱い、再試行します。

## 修復

`repair()`は、`rdc repo repair`で、また`health()`がokでないリポジトリについては、`rdc machine repair`で実行されます。自身のファイルの`health()`がokでない場合にだけ実行され、その後、`health()`が再び実行されます。失敗またはタイムアウトした`repair()`は、エラーです。まだウォームアップ中のリポジトリは、そのままにしておくべきです。

`repair()`は、`REDIACC_HEALTH_LEVEL`（`warning`または`error`）と、`REDIACC_HEALTH_OUTPUT`（`health()`の出力の末尾）を受け取ります。コメント行で、関数の安全性を宣言します。

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| クラス | 実行する人 |
|---|---|
| `auto-safe` | `rdc machine repair`と`rdc repo repair`が、自動で実行します |
| `auto-with-backup` | `--with-backup`を指定した場合だけ、スナップショットが成功した後に実行されます |
| `operator-only` | 自動では実行されません。`rdc repo repair`は、先に確認するか`--yes`を受け付け、`rdc machine repair`は実行しません |

宣言のない`repair()`は、`operator-only`です。`window=only`は、`--window-override`を指定しない限り、実行をマシンのメンテナンスウィンドウに限定します（[監視](/ja/docs/monitoring#repair)を参照）。複数の行がクラスを宣言している場合は、最も制限の厳しいものが採用されます。

## タイムアウト

`up()`と`down()`には、それぞれ10分が与えられます。`--up-timeout`と`--down-timeout`、またはマシン上の`RENET_UP_TIMEOUT`、`RENET_DOWN_TIMEOUT`、`RENET_HEALTH_TIMEOUT`、`RENET_REPAIR_TIMEOUT`で変更できます。Rediaccfileは、コメント行で上限を引き上げられます。

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| キー | 既定値 | 上限 |
|---|---|---|
| `up` | 10分 | 60分 |
| `down` | 10分 | 15分 |
| `backup` | 30秒 | 300秒 |
| `health` | 30秒 | 300秒 |
| `repair` | 5分 | 30分 |

指示子は、制限を引き上げるだけで、上限に切り詰められるため、リポジトリが`down()`を短くして、強制終了につなげることはできません。未知のキーは、警告とともに無視されます。タイムアウトになると、関数に停止が求められ、10秒後に強制終了されます。

## シャットダウンの順序

リポジトリのコンテナーは、その`down()`が終了するまで停止しません。これは、`rdc repo down --unmount`、`machine converge`、リポジトリのDockerサービスの再起動、ホストのシャットダウンが対象で、`down()`は、停止のたびに1回実行されます。

- `repo down --unmount`のように、先に`down()`が必要な経路で、`down()`がタイムアウトすると、コンテナーは動き続けます。`--force`を指定すると、そのまま続行します。
- ホストのシャットダウンやサービスの再起動の間に、`down()`がタイムアウトすると、強制終了され、停止は続行されます。
- Dockerデーモンやホストのクラッシュ、停電では、`down()`はスキップされます。

## 関連ページ

- [サービス](/ja/docs/services)
- [自動起動と復旧](/ja/docs/autostart-recovery)
- [監視](/ja/docs/monitoring)
