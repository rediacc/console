---
title: "パートナー管理"
description: "ルート管理者がパートナー、申請、案件、見積もり、証明書、試験、評価ライセンスを管理する方法。"
category: "Guides"
tags:
  - account
subcategory: account
order: 16.1
language: ja
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# パートナー管理

**/account/admin**にあるこれらのルート専用ページで、パートナープログラムを運営します。パートナー側の説明は[パートナーポータル](/ja/docs/partner-portal)にあります。

## パートナーと申請

| ページ | パス | 用途 |
|---|---|---|
| Partners | `/account/admin/partners` | 有効なパートナーの一覧（会社、ティア、参加日）。ティアとステータスで絞り込めます |
| Partner detail | `/account/admin/partners/:id` | **Update tier**、停止と再開、公開ディレクトリへの掲載の承認、評価の上限の上書き、コンプライアンスのチェックリスト、メンバー、証明書、案件 |
| Applications | `/account/admin/partner-applications` | 参加申請のキュー。**Review**で詳細を確認します。**Approve**でパートナー組織を作成し、サインイン用リンクをメールで送ります。**Reject**には、申請者に表示される理由が必要です |

Silver以上で有効な証明書が2つ揃っていない場合、実効ティアはRegisteredに下がります。

## 案件と見積もり

| ページ | パス | 用途 |
|---|---|---|
| Deals | `/account/admin/partner-deals` | 登録済み案件のキュー。複数のパートナーが登録したドメインは、競合としてフラグが付きます。**Approve**で90日間の保護期間が始まります。**Reject**には理由が必要です。発行済みの見積もりにはライセンス付与の状態が表示され、必要なら**Grant manually**で手動付与します |
| Quotes | `/account/admin/partner-quotes` | 全パートナーの発行済み見積もり。顧客、契約総額、マージン、有効期間を表示します。パートナーや、ライセンスを付与済みかどうかで絞り込めます |
| Quote detail | `/account/admin/partner-quotes/:id` | 提案の概要、パートナーの収益、関連する案件と顧客 |

見積もりの詳細ページで入金が確認できたら、**Record payment and grant license**を使うと、顧客のサブスクリプションが見積もりのエディションにアップグレードされます。付与は取り消せません。有効な評価ライセンスがある場合は、それに置き換わります。

## 認定

| ページ | パス | 用途 |
|---|---|---|
| Question bank | `/account/admin/question-bank` | 試験問題を、トラック、トピック、難易度ごとに作成・編集します。選択肢、正解、解説も設定できます。**Deactivate**にすると、新しい試験から問題が外れ、過去の受験結果はそのまま参照できます |
| Certificates | `/account/admin/certificates` | 全パートナーの認定。パートナーで絞り込めます。**Revoke**で証明書をただちに取り消します |
| Catalog versions | `/account/admin/catalog-versions` | 公開済みのオファービルダーのカタログ。**View**でバージョンを確認します。新しいバージョンはJSONを貼り付けて公開し、保存前に検証されます |

## 評価の監督

**/account/admin/evals**のページには、パートナーが発行した評価ライセンスが、パートナー、顧客、プラン、発行日、有効期限とともに一覧表示されます。ステータスや、7日以内に期限切れとなるライセンスで絞り込めます。**Revoke**で評価を終了し、顧客のトライアルサブスクリプションを停止して、パートナーの評価枠を1つ解放します。

## 関連ページ

- [管理ポータル](/ja/docs/admin-portal)
- [パートナーポータル](/ja/docs/partner-portal)
