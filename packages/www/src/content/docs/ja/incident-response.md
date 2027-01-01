---
title: "インシデント対応：調査、宣言、証拠の保全"
description: "リポジトリまたはマシンで調査を開き、証拠を検証し、インシデントを宣言して凍結し、24時間と72時間のクロックを開始して、rdcでエクスポートします。"
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: ja
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# インシデント対応

このワークフローは、お客様自身のリポジトリ内のインシデントを対象とします。[フォレンジック](/ja/docs/forensics)で説明しているレコードを読み取ります。Rediaccがホストするアカウントでは、これらのレコードは計画段階で、まだ利用できません。Rediacc自身のシステムで起きたインシデントは、[セキュリティインシデント対応](/ja/docs/security-incident-response)に従います。

## アクセス

調査には、有料プランと、所有者または管理者のロールが必要です。調査を開くときは、直近の再認証が求められ、その有効期間は60分です。すべての閲覧は監査されます。Rediaccのサポートがデータを見られるのは、お客様が発行したグラントがある場合だけで、その有効期間は最長7日、いつでも取り消せます。

CLIでの読み取りには`forensics:read`スコープが、宣言とクローズには`incident:manage`が必要です。所有者と管理者は、ポータルでの昇格したブラウザー承認の後に、両方を受け取ります。

## タイムラインを読む

ポータルの**調査**では、最初にアプリかサーバーと期間を選びます。一覧では、記録を送信していないものに印が付きます。アプリのページとサーバーのページには**調査**ボタンがあり、そのタイムラインを直接開けます。

Investigateページは、1つのリポジトリまたはマシンについて、監査イベント、実行、ネットワークフロー、ファイルのオープン、異常を、最大31日間の期間でタイムラインにまとめます。証拠がない区間は、マシンと理由を示す空白の行として表示されます。同じデータは、CLIからも利用できます。

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since`と`--until`は、ISO 8601の時刻、または`90m`、`24h`、`7d`のような現在からさかのぼる期間を受け付けます。既定の期間は、直近24時間です。

## 証拠を検証する

**証拠を検証**は、その期間のハッシュチェーンをブラウザー内で再計算し、欠落と編集をすべて一覧表示します。2 GiBを超える証拠は、ブラウザーでは大きすぎるため、ディレクトリから検証します。

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

欠落または編集が見つかると、コマンドは`1`で終了します。`--machine-key`は、ディレクトリの外から、64文字のマシンキーを渡すもので、複数回指定できます。

## インシデントを宣言する

宣言すると、証拠が凍結されます。インシデントは、期間、宣言者、認知の時刻とともに記録され、その期間は削除から保護され、リポジトリは`incident-<id>`のタグが付いたスナップショットとしてフォークされ、キャプチャは`full`に切り替わります。

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

3つのクロックは、認知の時点から始まります。認知は宣言より前に設定できますが、後にはできません。

| クロック | 期限 |
|---|---|
| 早期警告 | 認知から24時間後 |
| 通知 | 認知から72時間後 |
| 最終報告 | 通知から暦で1か月後 |

`rdc incident status [id]`は、各クロックを、pending、6時間以内に期限、overdue、doneのいずれかで表示します。

マシンでの手順が失敗した場合は、記録が保持され、`1`で終了し、失敗した手順だけを繰り返すコマンドが示されます。

```bash
rdc incident declare mail --resume <id>
```

`--resume`は、元の期間と認知の時刻を維持するため、`--since`、`--until`、`--aware-at`とは併用できません。

## 証拠をエクスポートする

```bash
rdc incident export <id> --out ./incident-evidence
```

エクスポートには、インシデントの記録、タイムライン、生の証拠ファイルが含まれます。チェーンはその過程で検証され、結果は`verification.json`に記録されます。証拠に欠落または編集がある場合、コマンドは`1`で終了します。`--stage`を付けると、代わりに署名付きのレポートが書き出されます（[インシデントレポート](/ja/docs/incident-reports)）。

## インシデントをクローズする

```bash
rdc incident close <id>
```

証拠の保全は、クローズの30日後に終了します。

## 関連ページ

- [フォレンジック](/ja/docs/forensics)
- [インシデントレポート](/ja/docs/incident-reports)
- [セキュリティインシデント対応](/ja/docs/security-incident-response)
