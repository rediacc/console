---
title: "起動時の自動起動"
description: "マシンの起動時に、リポジトリをマウントして、そのサービスを自動的に起動します。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: ja
sourceHash: "fb5985e3fa2c7bbb"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 起動時の自動起動

autostartがない場合、マシンの再起動後は、リポジトリを手作業でマウントして起動する必要があります。autostartを有効にすると、マシンは起動時に、リポジトリをマウントし、そのDockerデーモンを起動して、`up()`を実行します。シャットダウン時には、`down()`を実行し、デーモンを停止して、暗号化されたボリュームを閉じます。

autostartを有効にすると、リポジトリのキーファイルが、マシンのディスクに保存されます。そのマシンのroot権限を持つ人なら誰でも、パスフレーズなしでリポジトリをマウントできるようになります。先に、脅威モデルと照らして検討してください。

## 有効化と無効化

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

autostartがオンの間も、パスフレーズは引き続き使えます。無効にすると、保存されたキーが削除されます。

## マシン間の転送後

`repo push`、`repo pull`、移行の後は、新しいマシンのキーファイルが一致しなくなります。autostartが有効な場合、`rdc repo up`はそれを検出して、キーファイルを再生成し、`Refreshing keyfile credential for <guid>`と表示します。パスフレーズが変更されることはありません。autostartがオフの場合、チェックはスキップされ、失敗してもデプロイは妨げられません。

## 起動後の復旧

定期的なリコンサイラーが、起動後に停止したリポジトリを復旧します。[自動起動と復旧](/ja/docs/autostart-recovery)を参照してください。

## 関連ページ

- [サービス](/ja/docs/services)
- [自動起動と復旧](/ja/docs/autostart-recovery)
- [リポジトリ](/ja/docs/repositories)
