---
title: "監視：修復"
description: "マシンとリポジトリのヘルスに関するfindingへの安全な修正を適用し、メンテナンスウィンドウを設定し、ACMEチャレンジの衝突を解消します。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: ja
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 監視：修復

`rdc machine health`は報告するだけです。`rdc machine repair`は、安全な修正があるfindingに対処し、その後マシンを再チェックします。各修正は、まずfindingがまだ存在することを確認するため、2回目の実行では、何もすることがないと報告されます。

## 修復を実行する

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. `--dry-run`を付けて実行し、実行される内容を一覧表示します。
2. 付けずに実行すると、既定で許可されている修正が適用されます。
3. 最後の再チェックの結果を読みます。終了コードは、何も残っていなければ`0`、警告やoperator-onlyの項目が残っていれば`1`、エラーまたはcriticalのfindingが残っているか、修正が失敗した場合は`2`です。修復が`3`で終了することはありません。

各アクションは、タグ`rediacc-repair`でマシンのジャーナルに書き込まれ、`--output json`の`actions`配列に一覧表示されます。

## 修正のクラス

| クラス | 動作 |
|---|---|
| `auto-safe` | 既定で実行されます |
| `auto-with-backup` | `--with-backup`を指定した場合だけ、スナップショットが成功した後に実行されます。スナップショットが失敗すると、修正はキャンセルされます |
| `operator-only` | 実行されません。コマンドが、手動で実行する内容を表示します |

名前の付いたデータを削除する、またはお金がかかるものは、すべて`operator-only`です。

| finding | 修正 |
|---|---|
| `datastore.usage.high`、`repo.disk.high` | トリムを実行し、停止したコンテナー、不要なボリューム、未使用のイメージをプルーニングします |
| `container.unhealthy`、`container.restart-loop` | コンテナーを再起動します |
| Rediaccのサービスが、置き換え前のバージョンのまま動作している（コードの末尾が`.binary.replaced`） | 影響を受けるリポジトリのサービスを再起動します（メンテナンスウィンドウのみ） |
| `cert.expiry.near` | プロキシを再起動して、更新を再試行させます |
| `acme.challenge.cname-shared` | ACMEアンカーレコードを追加します（下記） |
| `repo.health.warning`、`repo.health.error` | リポジトリの`repair()`を実行します |
| `repo.unmounted`、`service.failed`、`service.restart-loop`、`backup.*`、`license.*` | 実行するコマンドとして表示されます |

SMART障害、温度、メモリ、失敗したバックアップの検証など、修正がないfindingは、報告だけが行われます。プルーニングが、Hubのユーザーのホームに触れることはありません。

## メンテナンスウィンドウ

一部の修正は、マシンのメンテナンスウィンドウ内でしか実行されません。ウィンドウはUTCで`HH:MM-HH:MM`と書き、午前0時をまたぐこともできます。ウィンドウのないマシンは、それらを自動的に実行することはありません。

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override`を使うと、ウィンドウ限定の修正を手動で実行できます。

## リポジトリの修復

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

このコマンドは、Rediaccfileが宣言する`repair()`関数（[サービス](/ja/docs/services)）を、同じクラスで実行します。宣言のない`repair()`は`operator-only`で、プロンプトに答えるか`--yes`を付けた場合にだけ実行されます。その後ヘルスが再び確認され、終了コードは最終的なレベルに従います。`0`はokまたはチェックなし、`1`は警告、`2`はエラーまたは修復の失敗です。

## ACMEチャレンジの衝突

ワイルドカードのDNSレコードがCNAMEの場合、すべての`_acme-challenge.<host>`の名前がそれに従うため、証明書の更新が衝突します。修正では、衝突しているそれぞれの名前に、プロキシのCloudflareトークンを使って、値`rediacc-acme-anchor`のTXTレコードを追加し、プロキシを再起動します。既存のレコードが変更されることはありません。`rdc machine infra push`の間にも実行されます。

`_acme-challenge.mail.example.com`を別のゾーンに向けるような、意図的な委任の場合は、プロキシの`config.env`にある`ACME_DELEGATED_NAMES`に証明書の名前を列挙します。列挙された名前は、アンカーされることも、報告されることもありません。使えるCloudflareトークンがない場合、委任があっても、findingは`operator-only`のままです。チェックが名前を解決できない場合は、`acme.challenge.unknown`を警告として報告します。

## 関連ページ

- [監視](/ja/docs/monitoring)
- [サービス](/ja/docs/services)
- [リポジトリ](/ja/docs/repositories)
