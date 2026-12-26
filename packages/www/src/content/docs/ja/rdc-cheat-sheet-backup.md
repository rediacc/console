---
title: "バックアップのチートシート"
description: "rdcのバックアップ、リストア、保持期間、スケジュール、移行のコマンドのクイックリファレンス。"
category: "Guides"
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: ja
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# バックアップのチートシート

スナップショット、リストア、保持期間、スケジュール、マシン間でのリポジトリの移動のコマンドです。スナップショットはチャンクストアに保存され、アカウントサーバーと、ライセンスのあるリポジトリが必要です。すべてのオプションは、どのコマンドでも`--help`で確認できます。一般的なコマンドは、[RDC CLIチートシート](/ja/docs/rdc-cheat-sheet)にあります。

## スナップショットとリストア

| コマンド | 説明 |
|---------|-------------|
| `rdc backup snapshot <repo>` | スナップショットをアップロードします。最初に完全なインベントリ、その後は変更されたデータ |
| `rdc backup snapshot <repo> --dry-run` | アップロードされる内容を報告します |
| `rdc backup manifests <repo> -o json` | 保存されたスナップショットを、リポジトリとマシンとともに一覧表示します |
| `rdc backup browse <repo>` | リポジトリに含まれるファイルを一覧表示します |
| `rdc backup verify <repo>` | バックアップを、チャンクストアに照らして検証します |
| `rdc backup usage` | クォータに対する保存バイト数 |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | スナップショットを新しい名前でリストアして起動します |
| `rdc backup snapshots delete <repo> <snapshot-id>` | 1つのスナップショットを削除します。次回のガベージコレクションで、そのデータが解放されます |

## 保持期間

| コマンド | 説明 |
|---------|-------------|
| `rdc backup retention <repo>` | リポジトリの系統に適用されているポリシーを表示します |
| `rdc backup retention preview <repo>` | 次回のスイープで削除されるものを表示します |
| `rdc backup retention set <repo> --keep-daily 7` | ポリシーを宣言します。`--stream <id>`で、1つのストリームに限定します |
| `rdc backup retention clear <repo>` | ポリシーを削除し、すべてのスナップショットを保持します |

## 戦略とスケジュール

戦略は、バックアップ先、スケジュール、モードを結び付けます。`backup schedule`は、紐づいた戦略を、タイマーとしてマシンにデプロイします。

| コマンド | 説明 |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | 戦略を作成または更新します |
| `rdc backup strategy list`、`show <name>`、`remove <name>` | 戦略を確認または削除します |
| `rdc backup schedule -m <machine>` | 戦略をデプロイします。`--dry-run`でタイマーをプレビューします |
| `rdc backup run [<name>] -m <machine>` | 戦略を今すぐ実行します |
| `rdc backup status [<name>] -m <machine>` | タイマーの状態、最近の結果、バックアップが停止しているリポジトリ |
| `rdc backup cancel [<name>] -m <machine>` | 実行中のバックアップをキャンセルします |

## マシン間でリポジトリを移動する

| コマンド | 説明 |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | バックアップのアーティファクトとして、別のマシンにコピーします |
| `rdc repo pull <repo>@<machine> --from <machine>` | 別のマシンからプルします。`--up`で起動します |
| `rdc repo migrate <repo> --to <machine>` | リポジトリを移動し、DNSを更新します |
| `--checkpoint` | このバージョンでは受け付けられません。アプリはディスクから起動します |
| `--provision <provider>` | クラウドプロバイダーに、宛先を作成します |
| `--bwlimit <limit>` | `10M`など、転送の帯域幅を制限します |
| `--skip-dns` | 移行で：DNSを変更しません |

プッシュされたコピーは、バックアップのアーティファクトです。`rdc backup restore`で起動します。

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [バックアップ先](/ja/docs/backup-destinations)
- [RDC CLIチートシート](/ja/docs/rdc-cheat-sheet)
