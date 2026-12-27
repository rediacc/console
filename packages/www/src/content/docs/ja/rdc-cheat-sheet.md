---
title: "RDC CLIチートシート"
description: "すべてのデプロイで使うrdcコマンドのクイックリファレンス。すべてのオプションは、どのコマンドでも--helpで確認できます。"
category: "Guides"
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: ja
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC CLIチートシート

すべてのデプロイで使うコマンドを、作業ごとにまとめています。リポジトリは、参照で指定します。`name`、フォークの場合は`name:tag`、必要に応じて`name@machine`です。バックアップと移行のコマンドは、[バックアップのチートシート](/ja/docs/rdc-cheat-sheet-backup)にあります。すべてのオプションは、どのコマンドでも`--help`で確認できます。

## リポジトリのライフサイクル

| コマンド | 説明 |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | リポジトリを作成します |
| `rdc repo up <repo>` | リポジトリをマウントしてデプロイします |
| `rdc repo down <repo>` | リポジトリを停止します。`--unmount`でロックもします |
| `rdc repo list [-m <machine>]` | リポジトリを一覧表示します |
| `rdc repo fork <repo> --tag <tag>` | 変更されていないデータを共有する、ほぼ瞬時のフォーク。`--up`で起動します |
| `rdc repo promote <repo>:<tag>` | 検証済みのフォークを本番に昇格します |
| `rdc repo resize <repo> --size <size>` | 停止中のリポジトリのサイズを変更します。`repo expand`は、稼働中のリポジトリを拡張します |
| `rdc repo delete <repo>` | リポジトリを削除します。アプリのディスクは少なくとも7日間保持されます |
| `rdc repo undelete <repo>` | 削除されたアプリを元に戻します |

## バックアップの正確なファイル一覧

`rdc backup browse --at` は、保存されたスナップショット内のファイルを表示します。起動時に自動で開始しないリポジトリでは、この一覧は稼働中のファイルから読み取られるため、スナップショットと少し異なることがあります。復元されるファイルは、どちらの場合も正しいものです。厳密ブラウズを使うと一覧が正確になります。既定ではオフで、マシンにcryptsetup 2.7以降が必要です。

| コマンド | 説明 |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | オンにします。次回のマウントから有効です。`--yes` は確認の質問を省略します |
| `rdc repo exact-browse disable <repo>` | オフにして、キーをただちに削除します。リポジトリの代わりに `-m <machine>` を指定すると、マシン全体が対象になります |
| `rdc repo exact-browse status <repo>` | 設定を表示します。`keyActive` はキーがメモリにあるかどうかを示します |

リポジトリがマウントされている間、暗号化キーのもう一つのコピーがカーネルメモリに保持されます。プログラムはそれを読み取れず、ディスクに書き込まれることもありません。マシンのrootは、それを使ってリポジトリの別のコピーを開くことができます。カーネルが `lockdown=confidentiality` で動作しているマシンではオフのままにしてください。そこでは、rootが本来持たない権限をrootに与えてしまいます。

`disable` の後、`status` で `keyActive` が `no` になっている必要があります。マシン上で `sudo keyctl search @u logon rediacc:vk:<guid>` を実行しても、キーは見つかりません。

## リポジトリごとのシークレット

書き込み専用の、デプロイ時の認証情報です。`get`が返すのはダイジェストで、値は返しません。フォークはシークレットを引き継がないため、フォークには明示的に設定します。[リポジトリ](/ja/docs/repositories-secrets)を参照してください。

| コマンド | 説明 |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | シークレットを作成します。値は標準入力から読み取ります。`--mode env\|file`で、受け渡し方法を選びます |
| `rdc repo secret unset <repo> --key <KEY> --current -` | シークレットを削除します。証明として、その値を標準入力から渡します。その後、新しい値を設定してください。`--rotate-secret`は確認を省略し、監査されます |
| `rdc repo secret list <repo>` | 名前と受け渡しのモード |
| `rdc repo secret get <repo> --key <KEY>` | ダイジェストとモード |
| `rdc repo secret unset <repo> --key <KEY> --current -` | シークレットを削除します |

## マシン

| コマンド | 説明 |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | マシンを登録します |
| `rdc machine setup <machine>` | マシンをプロビジョニングします |
| `rdc machine status <machine>` | 完全なステータス。`--system`、`--containers`、`--repositories`、`--services`、`--network`、`--block-devices`で絞り込みます |
| `rdc machine prune <machine>` | 孤立したリソースを削除します。`--dry-run`でプレビューします |
| `rdc machine deprovision <machine>` | クラウドでプロビジョニングしたマシンを破棄します |

## ターミナル、コンテナー、同期

| コマンド | 説明 |
|---------|-------------|
| `rdc term connect <machine\|repo>` | マシン、またはリポジトリの中でシェルを開きます |
| `rdc term connect <repo> -c "<command>"` | 1つのコマンドを実行して終了します |
| `rdc repo sync upload <repo> --local <paths...>` | ファイルまたはディレクトリをアップロードします |
| `rdc repo sync download <repo> --local <dir>` | ディレクトリをダウンロードします |
| `rdc repo logs <repo> -c <container> --follow` | コンテナーのログをストリーミングします |
| `rdc repo exec <repo> -c <container> -- <command>` | コンテナーでコマンドを実行します。`-i`でシェルを開きます |
| `rdc repo tunnel <repo> -c <container> --port <port>` | コンテナーのポートを転送します |
| `rdc vscode connect <repo>` | リモートSSHセッション。`--browser`で、ブラウザーでエディターを提供します |

## 設定

| コマンド | 説明 |
|---------|-------------|
| `rdc config init <name>` | 名前付きのconfigを作成します |
| `rdc config list` | configを一覧表示します。`show`と`current`で確認します |
| `rdc --config <name> <command>` | 名前付きのconfigで実行します |
| `rdc doctor` | ツールチェーンとセットアップを確認します |

## フィードバック

| コマンド | 説明 |
|---------|-------------|
| `rdc feedback report --last` | 直近に失敗したコマンドからレポートをプレビューします。`--yes`で送信します |
| `rdc feedback list` | レポートを追跡します |

## 関連ページ

- [バックアップのチートシート](/ja/docs/rdc-cheat-sheet-backup)
- [CLIリファレンス](/ja/docs/cli-application)
- [ツール](/ja/docs/tools)
- [トラブルシューティング](/ja/docs/troubleshooting)
