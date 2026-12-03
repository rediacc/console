---
title: "管理ポータル"
description: "ダッシュボードやサブスクリプションから、顧客、AIクレジット、請求書まで、Rediaccの管理ポータルのルート専用ページの役割。"
category: "Guides"
tags:
  - account
subcategory: account
order: 16
language: ja
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 管理ポータル

管理ポータルは、Webポータルのうちルート専用の部分で、**/account/admin**にあります。アカウントサーバーの運用者向けで、ホスト型サービスならRediacc、オンプレミス環境ならそのルートが対象です。同じページが提供されます。顧客やパートナーには表示されません。このページでは、インストール、サブスクリプション、顧客の管理を扱います。パートナーの管理と、お問い合わせ、フィードバック、ニュースレターのページは、それぞれ別のページにあります。

## インストールとサブスクリプション

| ページ | パス | 用途 |
|---|---|---|
| Dashboard | `/account/admin` | 顧客、サブスクリプション、マシン、プラン別とステータス別のサブスクリプション、直近のマシンのアクティベーション。サービスの状態を確認する最初の場所です |
| Activity | `/account/admin/activity` | インストール全体のイベントログ。カテゴリ、種類、顧客ID、サブスクリプションIDで絞り込め、**View details**でイベントを開けます |
| Subscriptions | `/account/admin/subscriptions` | 顧客、プラン、ステータス、マシン数、有効期限つきの全サブスクリプション。検索、絞り込み、**View**、**Create New**、削除ができます |
| New subscription | `/account/admin/subscriptions/new` | チェックアウトを経ずに成立した契約のために、サブスクリプションを手動で発行します。顧客のメールアドレスまたはID、種類（subscription、trial、perpetual）、最大アクティベーション数、任意の有効期限を指定します |
| Subscription detail | `/account/admin/subscriptions/:id` | プラン、機能、リソース上限、月ごとの発行カウンター、アクティベート済みのマシンと最終チェックイン。**Edit**で上限を変更し、**Delete**でサブスクリプションを削除します |

## 顧客とサポート

**/account/admin/customers/:id**の顧客ページには、登録情報、ロール、サブスクリプションが表示されます。**Unlock Account**で、ログインのロックアウトを解除します。コンソールの監査設定を使うと、プランに関係なく、指定した日付以降の顧客の監査履歴を見られるようになります。

**/account/admin/name-changes**のページでは、メンバーからの表示名の変更申請を審査します。**Approve**で名前がただちに反映されます。**Reject**にはメモが必須で、メンバーに表示されます。

## AIクレジット

**/account/admin/ai-credits**のページで、RediaccのAIサービスを制御します。

1. グローバルスイッチで、すべての組織のAIを一時停止または再開します。
2. 組織ごとに残高を確認し、**Block AI**または**Unblock AI**を使います。
3. **Grant credits**を選ぶと、金額、支払い参照、月数での有効期限を指定してロットを追加できます。ロットは返金できます。

## 請求書

**/account/admin/invoices**のページには、全顧客の請求書がアーカイブされ、請求書の件数、支払済みの請求書、売上が表示されます。請求書番号で検索し、ステータス（paid、open、void、uncollectible）で絞り込めます。**Regenerate PDF**で文書を再生成します。

## ルートAPIトークン

**/account/admin/root-tokens**のページでは、1つの固定IPからルートとして動作するエージェント向けに、ルート権限のトークンを発行します。TOTPセッションが必要です。

1. 名前と有効期限（日数）を入力して、トークンを作成します。
2. シークレットをコピーします。表示されるのは一度だけです。
3. 有効なトークンの数が上限に達している場合は、新しく発行する前に、未使用のトークンを失効させます。

テーブルには、紐づいたIP、最終使用日時、有効期限が表示され、**Revoke**でトークンを終了できます。

## 関連ページ

- [パートナー管理](/ja/docs/admin-portal-partners)
- [お問い合わせ、フィードバック、ニュースレターの管理](/ja/docs/admin-portal-inbox)
- [ライセンスチェーンと委任](/ja/docs/license-chain)
- [オンプレミスインストール](/ja/docs/on-premise)
- [セキュリティインシデント対応](/ja/docs/security-incident-response)
- [Config Storage](/ja/docs/config-storage)
