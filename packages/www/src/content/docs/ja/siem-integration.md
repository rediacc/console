---
title: "SIEM連携"
description: "Rediaccの監査イベントを、Splunk、OpenSearch、Sentinel、またはOpenTelemetry互換のSIEMにルーティングし、同じイベントをポータルで読み取ります。"
category: "Guides"
tags:
  - security
  - operations
subcategory: operations
order: 15
language: ja
sourceHash: "1c4f84349bd88ca4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM連携

すべてのアカウントレベルのイベント（サインイン、Config Storage、ライセンス）と、すべてのマシンレベルのCLI操作（`cli.repo.up`、`cli.repo.fork`、`cli.backup.push`、`cli.term.session`）は、アカウントサーバーの監査ログに保存され、OpenTelemetryのログレコードとしても出力されます。アカウントサーバーを指すOpenTelemetry Collectorが、それらのレコードを、Splunk、OpenSearch、Microsoft Sentinel、AWS CloudWatch、またはほかのSIEMに転送します。

Collectorのリファレンスのデプロイは、公開リポジトリの[`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector)にあります。

## レコードの属性

イベントの種類は、閉じた一覧で、追加にはCIで制御されるコードの変更が必要なため、ルールの作成者は、この語彙を前提にできます。

| 属性 | 意味 |
|---|---|
| `event.domain` | 常に`rediacc.audit`。ほかのログを無視するために、これで絞り込みます |
| `event.name` | `cli.repo.up`などの、イベントの種類 |
| `event.source` | `cli`、`api`、`system`など |
| `enduser.id` | 操作を開始したユーザー |
| `organization.id`、`team.id` | 組織とチームの範囲 |
| `audit.data.*` | フラット化された操作の詳細 |

## パイプラインをセットアップする

1. Collectorをデプロイします。

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   `:4318`（HTTP経由のOTLP）でリッスンし、既定ではレコードを自身の出力に表示します。最初にパイプラインを確認するのに便利です。

2. アカウントサーバーを、環境変数でそれに向け、サーバーを再起動します。オンプレミスのサーバーは、プロセスの環境で設定します。

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. `config.yaml`で、エクスポーターを1つコメント解除し、`logs`パイプラインの`debug`の代わりに使って、Collectorを再起動します。ファイルには、OpenSearch、Splunk HEC、AWS CloudWatch Logs、Microsoft Sentinel（Azure Monitorエクスポーター経由）の例があります。ログを受け付ける[contribのエクスポーター](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter)なら、どれも使えます。

パスワード、トークン、シークレットなどの機密性の高いキーは、エクスポートの前に、Collectorでマスキングされます。

## 検知ルール

イベントは、[Sigma](https://sigmahq.io)ルールに適しており、`sigma-cli`が、各SIEMのネイティブなクエリに変換します。次のルールは、失敗したリポジトリのフォークに一致します。

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## 信頼性

出力は、投げっぱなしです。Collectorが停止しても、Rediaccのリクエストがブロックされたり失敗したりすることはなく、すべてのイベントは、引き続き監査ログに保持されます。Collectorのバッチ処理と再試行が、短い停止をカバーします。

## コンプライアンス

監査パイプラインは、GDPR第30条、SOC 2のCC6.1とCC7.2、PCI DSSの要件10、NIS2第21条などの、アクセスのログと監視に関する管理策への入力です。インシデントのタイムライン、クロック、段階的なレポートは、別の機能です（[インシデント対応](/ja/docs/incident-response)）。

## コンソールの監査

**/account/console/audit**は、ウェブコンソールを通じて行われた操作を、オーナーと管理者向けにポータル内で表示します。誰が何を実行したかがわかり、SIEMを組み込む前の最も手早い確認方法です。

1. レコードを読みます。コマンドの実行、configとポリシーの保存、ステップアップ、公開が、新しい順に、時刻、種類、実行者、対象、詳細とともに表示されます。エージェントとサポートの実行者には、印が付きます。
2. イベントの種類または実行者のユーザーIDで絞り込み、**Load more**で、より古いレコードを表示します。
3. ハッシュチェーンを確認します。日ごとに、intact、broken、not compacted yetのいずれかが表示され、読み取れないレコードは数えられます。

監査のないプランの組織には、日ごとのレコード数のプレビューと、サブスクリプションのページへのリンクが表示されます。

## 関連ページ

- [監視](/ja/docs/monitoring)
- [フォレンジック](/ja/docs/forensics)
- [セキュリティモデル](/ja/docs/security-model)
