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
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

ログは、コンテナーが削除されて新しいコンテナーが作成されても継続します。サイズは`logrotate`で制限します。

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

長期間稼働しているホストには、ユーザーごとのdata-rootがたまっていきます。デーモンがすでになく、しきい値（既定は30日）より古いものを、先にプレビューしてから削除します。その中のイメージも削除されます。

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

毎日実行するには、2つ目のコマンドを、cronなどホストのスケジューラーでスケジュールします。`--max-age`には、`12h`、`30d`、`2w`のように時間、日、週を指定できますが、`0`は指定できません。

## ユーザーの環境を停止する

[ダッシュボード](#dashboard)では、各環境に**Stop**ボタンがあります。ユーザーは自分の環境を停止します。管理者はすべての環境を表示でき、どれでも停止できます。停止すると、実行中のプロセスは終了します。ワークスペースとホームフォルダーは、[エフェメラルモード](/ja/docs/hub-configuration#ephemeral-mode)を除いて残ります。

管理者を指定するには、`hub/.env`の`HUB_ADMIN_USERS`に管理者のユーザー名をカンマ区切りで設定し、マシン上でHubを再起動します。

```bash
sudo systemctl restart rediacc-hub
```

再起動しても環境は停止せず、ユーザーはサインインしたままです。

rootは、サインインせずにHubのマシン上で操作することもできます。Hubが7112以外のポートで待ち受けている場合は、`--port <port>`を追加します。

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

プロバイダーでユーザーを削除すると、次回のサインインから反映されます。`signout`はアクセスを今すぐ終了し、開いているターミナルを閉じますが、環境は`stop`かアイドルタイムアウトまで動き続けます。停止する前に、ユーザーをサインアウトさせてください。サインインしているユーザーの次のリクエストで、環境が再び起動するためです。

`HUB_ADMIN_USERS`、この3つのコマンド、日や週で指定する`--max-age`には、4.0.1より新しいRediaccエージェントが必要です。`rdc machine setup <machine>`でエージェントを更新できます。

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hubの設定](/ja/docs/hub-configuration)
- [Hub OAuth](/ja/docs/hub-oauth)
- [バックアップとリストア](/ja/docs/backup-restore)
