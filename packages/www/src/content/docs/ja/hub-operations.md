---
title: "Hubの運用"
description: "ダッシュボードと監査ログでHub環境を監視し、放置されたユーザーごとのデータを整理します。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ja
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hubの運用

このページでは、稼働中のHubの日常的な作業として、ダッシュボード、監査ログ、放置されたユーザーデータの整理を説明します。インストールについては、[Hub](/ja/docs/hub)を参照してください。

## ダッシュボード

各ユーザーは、Hubのドメインの`/_hub/dashboard`にダッシュボードを持ちます。稼働中の環境とそのステータスとテンプレート、各ルートへのワンクリックのリンク、アイドルタイマー、ユーザーごとのディスク使用量、コンテナーとイメージの数が表示されます。統計は約30秒ごとに更新されます。

## 監査ログ

ユーザーごとのデーモンで、ユーザーが起こしたコンテナーまたはイメージのイベント（create、start、stop、destroy、kill、pull、push）は、すべて1行のJSONとして`/var/log/rediacc/hub/<user>.log`に追記されます。

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

ログは、チェックポイントとリストアをまたいで継続します。サイズは`logrotate`で制限します。

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## 放置されたデータを整理する

長期間稼働しているホストには、ユーザーごとのdata-rootがたまっていきます。デーモンがすでになく、しきい値（既定は30日）より古いものを、先にプレビューしてから削除します。

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

毎日実行するには、このコマンドをsystemdタイマー（`OnCalendar=daily`、`Persistent=true`）でスケジュールし、サービスが2つ目のコマンドを実行するようにします。

## ユーザーの環境を停止する

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hubの設定](/ja/docs/hub-configuration)
- [Hub OAuth](/ja/docs/hub-oauth)
- [バックアップとリストア](/ja/docs/backup-restore)
