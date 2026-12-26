---
title: "監視"
description: "マシンのヘルス、リポジトリのヘルス、コンテナー、サービス、ストレージを確認し、CLIから診断を実行します。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: ja
sourceHash: "3f198cf606092ff9"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 監視

CLIは、マシン、そのリポジトリ、コンテナー、サービス、ローカル環境のヘルスを報告します。すべてのチェックは読み取り専用で、終了コードを返すため、同じコマンドを手作業でもCIでも使えます。

## マシンのヘルス

```bash
rdc machine health server-1
```

レポートは、システムリソース、コンテナー、systemdサービス、ディスクのヘルス、リポジトリのマウントと使用量、バックアップ、ライセンス、古いRediaccエージェントのプロセス、リポジトリのヘルス、プロキシの証明書を対象とします。各findingには、コード、重大度（`info`、`warning`、`error`、`critical`）、対象、詳細があります。安全な修正があるfindingには、`fix`も付きます。

| 終了コード | 意味 |
|---|---|
| `0` | findingなし |
| `1` | 警告 |
| `2` | エラー |
| `3` | critical：ディスクの障害、またはリスタートループに入ったコンテナーやサービス |

`findings`とリポジトリごとの`repo_health`エントリを含む、完全なレポートを得るには、`--output json`を追加します。

有効期限まで21日を切った証明書は、`cert.expiry.near`（警告で、7日を切るとエラー）になります。プロキシは30日前に更新するため、アラートは、更新が数日間失敗し続けていることを意味します。`acme.challenge.cname-shared`は、更新が衝突する原因となるDNSレコードを示します。どちらも、[修復](/ja/docs/monitoring-repair)で解消できます。

## リポジトリのヘルス

Rediaccfileは、`health()`関数を定義できます。終了コード`0`はok、`1`は警告、`2`はエラーです（[サービス](/ja/docs/services)）。

```bash
rdc repo health my-app@server-1
```

`health()`チェックのないリポジトリは、**no check**と表示して`0`で終了します。正常と報告されることはありません。タイムアウトした、強制終了された、またはマシンに到達できなかったチェックは、エラーです。`rdc machine health`は、マウントされたすべてのリポジトリのチェックを実行し、最も悪いレベルを、自身の終了コードに反映します。

## コンテナー、サービス、リポジトリ

`rdc machine status`は、ビューごとに1つのフラグを取ります。どのビューも`--output json`を受け付けます。

| コマンド | 表示する内容 |
|---|---|
| `rdc machine status server-1` | ホスト、メモリ、ディスク、データストア、リポジトリごとの概要 |
| `rdc machine status server-1 --containers` | コンテナーの状態、ヘルス、CPU、メモリ、所有するリポジトリ |
| `rdc machine status server-1 --services` | systemdのユニット、状態、再起動の回数 |
| `rdc machine status server-1 --repositories` | サイズ、マウントの状態、Dockerデーモン、コンテナー、ディスク使用量 |

`--health-check`は、コンテナーのアクティブなチェックを追加します。`--stability-check`は、失敗したユニットと、3回を超えて再起動したユニットにフラグを立てます。`--search <text>`は、名前またはマウントパスでリポジトリを絞り込みます。

## ストレージのヘルス

`rdc machine status server-1 --storage-health`は、リポジトリごとのクォータ、割り当て、固有のデータと共有のデータ、回収可能な領域と、プールのサマリーを報告します。[ストレージのヘルスとスクラブ](/ja/docs/monitoring-storage)を参照してください。

## 修復

`rdc machine repair`は、ヘルスのfindingに安全な修正を適用し、再チェックします。クラス、メンテナンスウィンドウ、リポジトリの修復、ACMEアンカーは、[修復](/ja/docs/monitoring-repair)にあります。

## 診断

```bash
rdc doctor
```

`rdc doctor`は、CLI、Node.js、Rediaccエージェント、Docker、有効なconfig、SSHキー、ローカルの仮想マシンのサポートを確認します。各チェックは、OK、Warning、Errorのいずれかを報告し、終了コードはそれに応じて`0`、`1`、`2`になります。何かが失敗したときは、最初にこれを実行してください。

## デプロイ中のサービスの準備確認

`repo up`の間、Dockerが正常と報告したサービスは、すぐに信頼されます。それ以外のHTTPサービスは、最大15秒間、TCPでプローブされます。起動の遅いサービスに[Dockerのヘルスチェック](https://docs.docker.com/reference/dockerfile/#healthcheck)を設定すると、デプロイに、明確な準備完了のシグナルを与えられます。

## 関連ページ

- [監視：修復](/ja/docs/monitoring-repair)
- [監視：ストレージのヘルスとスクラブ](/ja/docs/monitoring-storage)
- [トラブルシューティング](/ja/docs/troubleshooting)
- [サービス](/ja/docs/services)
- [SIEM連携](/ja/docs/siem-integration)
