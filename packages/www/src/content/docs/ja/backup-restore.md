---
title: "バックアップとリストア"
description: "暗号化されたリポジトリをチャンクストレージにスナップショットとして保存します。アップロードされるのは変更されたセルだけで、すべてのスナップショットを直接リストアできます。別のマシンにコピーを残すこともできます。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: ja
sourceHash: "d5475f5f594954ca"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# バックアップとリストア

Rediaccは、暗号化されたリポジトリをバックアップし、同じマシンでも別のマシンでもリストアできます。マシンから出るのは暗号文だけで、リストアにはconfigにあるリポジトリの認証情報が必要です。

独立した2つの方法があります。一方の方法でバックアップされたリポジトリが、もう一方の方法でもバックアップされているとは限りません。

| 方法 | コマンド | 用途 |
|------|---------|-----|
| チャンクストレージへのスナップショット | `rdc backup snapshot` | 過去に戻れる履歴。メインの方法です |
| 別のマシンへのコピー | `rdc repo push`, `rdc repo pull` | 直接管理できるハードウェア上の現在の状態。クラウドアカウントは不要です |

## スナップショットを取る

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

最初の実行では、書き込まれたすべてのセルがアップロードされます。以降の実行では、ストアにまだないセルだけがアップロードされ、すべてのスナップショットは、増分のチェーンなしで直接リストアできます。スナップショットには、マシンから到達できるアカウントサーバーと、ライセンスのあるリポジトリが必要です。満たされていないと、`--dry-run`を含め、コマンドは拒否されます。[スナップショット](/ja/docs/backup-restore-snapshots)を参照してください。

## リストア

`rdc backup restore`は、バックアップを稼働中のリポジトリに変換します。チャンクストレージでも、プッシュによってマシンに残されたコピーでも、同じコマンドです。

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. `rdc backup manifests my-app`で、スナップショットのIDを一覧表示します。
2. `--at`で時点を選びます。スナップショットIDまたはRFC 3339の時刻を指定できます。時刻は、その時刻以前の最新のスナップショットに解決され、それ以前のスナップショットがない時刻は拒否されます。
3. `--as`で結果に名前を付けます。新しい名前でのリストアは何も上書きせず、すでに存在する名前は拒否されます。
4. 転送後にリポジトリをデプロイするには、`--up`を追加します。

何かを配置する前に、リストアは、組み立てたイメージをconfigのパスフレーズで試しに開きます。失敗した場合は何も配置されず、ダウンロードしたものは再試行のために保持されます。`--allow-unopenable`を使うと、パスフレーズを変更する前のイメージを配置できます。

Rediaccに保存されたシークレットは、リストアしても戻りません。`--up`を付けずにリストアし、`rdc repo secret set <repo> --key <KEY> --value - --current ""`で再設定してから、`rdc repo up <repo>`でリポジトリを起動してください。[リポジトリのシークレット](/ja/docs/repositories-secrets)を参照してください。

| フラグ | 効果 |
|------|--------|
| `--from <storeId>` | フォールバックなしで、指定した1つのストアを読み取ります。[バックアップ先](/ja/docs/backup-destinations)を参照してください |
| `--any-stream` | `--at`と併用すると、ほかのマシンや、系統のフォークのスナップショットも対象にします |
| `--path <file-or-dir>` | `--at`と併用して、そのパスだけをリストアします |
| `--to <dir>` | `--path`と併用して、配置先を指定します |
| `--no-seed` | すべてのチャンクをストアから取得します。ストアが読み取れることの確認になります |
| `--salvage` | `--as`と併用して、失われたチャンクを飛ばして続行します。[検証と修復](/ja/docs/backup-restore-verify)を参照してください |

[Config Storage](/ja/docs/config-storage)を使うと、新しいマシンで認証情報を復元できます。

## 保持期間

サーバーは、リポジトリの系統ごとの保持ポリシーに従って、スナップショットをプルーニングします。`rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`で宣言します。ルール、プレビュー、削除の遅延は、[保持期間とストレージ](/ja/docs/backup-restore-retention)にあります。

## ホスト型のバックアップストレージ

ポータルの`/account/backup-storage`にあるStorageページでは、ホスト型バックアップの使用量をプランの上限と比較し、それを使っているリポジトリを確認できます。無料ライセンスのマシンには、ホスト型バックアップがありません。上限を超えると、既存のバックアップは保持され、使用量が下がるかプランが大きくなるまで、新しいアップロードはブロックされます。

## このセクションの内容

- [スナップショット](/ja/docs/backup-restore-snapshots)：仕組み、コスト、制限。
- [コールドスナップショット](/ja/docs/backup-restore-cold)：アプリケーション整合の実行。
- [マシン間のコピー](/ja/docs/backup-restore-machine-copy)：プッシュ、プル、移行。
- [保持期間とストレージ](/ja/docs/backup-restore-retention)：ポリシー、削除の遅延、使用量。
- [検証と修復](/ja/docs/backup-restore-verify)：段階、パスフレーズの確認、救出。
- [クリティカルティアのバックアップ](/ja/docs/backup-restore-critical)：目標、フック、セルサイズ。
- [スケジュールされたバックアップ](/ja/docs/backup-restore-schedules)：戦略とタイマー。

## 関連ページ

- [バックアップ先](/ja/docs/backup-destinations)
- [バックアップのダウンロード](/ja/docs/backup-download)
- [プルーニング](/ja/docs/pruning)
