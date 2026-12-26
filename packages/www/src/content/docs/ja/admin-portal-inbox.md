---
title: "お問い合わせ、フィードバック、ニュースレターの管理"
description: "ルート管理者が、お問い合わせ、CLIのフィードバックレポート、ニュースレター購読者、リードマグネットのダウンロードを確認する方法。"
category: "Guides"
tags:
  - account
subcategory: account
order: 16.2
language: ja
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# お問い合わせ、フィードバック、ニュースレターの管理

**/account/admin**にあるこれらのルート専用ページには、訪問者やユーザーから届いた内容が集まります。

## お問い合わせ

| ページ | パス | 用途 |
|---|---|---|
| Overview | `/account/admin/contact` | お問い合わせフォームの件数：合計、過去7日間、件名別 |
| Submissions | `/account/admin/contact/submissions` | 名前、件名、送信元、言語つきの各メッセージ。ステータス（new、read、replied、archived）と件名で絞り込めます。ステータスの設定とメッセージの削除もここで行います |

## フィードバック

フィードバックは`rdc feedback`コマンドから届きます。

| ページ | パス | 用途 |
|---|---|---|
| Overview | `/account/admin/feedback` | 固有のフィンガープリント数と総発生数。レポートへのリンクつき |
| Reports | `/account/admin/feedback/reports` | フィンガープリントごとにまとめたレポート。コマンド、エラー、発生数、報告者、組織、バージョン、初回と最終の確認日時を表示します。グループのステータスはここで変更します。修正済みのグループには、修正したバージョンが記録されます |

## ニュースレター

| ページ | パス | 用途 |
|---|---|---|
| Growth | `/account/admin/newsletter` | 流入元別の購読者、コンバージョン率、リードマグネットのダウンロード |
| Subscribers | `/account/admin/newsletter/subscribers` | 流入元、言語、ステータス（pending、confirmed、unsubscribed）つきの購読者。ステータスや流入元で絞り込め、購読者を削除できます |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | 会員限定のWebサイト資料のダウンロード。マグネットと日付つき |

## 関連ページ

- [管理ポータル](/ja/docs/admin-portal)
- [パートナー管理](/ja/docs/admin-portal-partners)
