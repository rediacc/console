---
title: "バックアップのダウンロード"
description: "リポジトリの暗号化されたイメージを、ローカルのディレクトリや外付けドライブにコピーし、スナップショットごとに1つのファイルを残すか、マシンなしでバックアップストアから再構築します。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: ja
sourceHash: "3e9ec3ec5851a66f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# バックアップのダウンロード

`rdc backup download`は、リポジトリの暗号化されたイメージのコピーを、ローカルのディレクトリや外付けドライブに保持します。このコピーは、マシン上にあるものと同じ暗号文で、それを開くための認証情報はconfigに残ります。そのため、安全に保つには[Config Storage](/ja/docs/config-storage)への登録が有効です。認証情報がなければ、イメージは開けません。

## マシンからダウンロードする

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. ドライブをマウントします。`--to`は、既存の書き込み可能なディレクトリでなければならず、作成されることはありません。
2. コマンドを実行します。実行のたびに、リポジトリのスナップショットを一時的に取り、rsyncで差分を送って、マシンのスナップショットとsha256を比較します。
3. イメージは`<machine>/<name>.<tag>.<time>.img`にあり、横に`.state.json`ファイルが置かれます。

実行のたびに別のファイルが書き込まれるため、以前のコピーは残ります。転送量と容量を節約するには、`--update`を付けます。すると、最新の以前のコピーがrsyncの差分で新しいスナップショットに作り替えられ、ターゲットに必要なのは2つ分ではなく1つ分の空き容量になります。古いコピーは残らず、出力には両方のスナップショットが表示されます。`--update <file>`で別のコピーを選べます。空き容量は最初に確認されます。

便利なフラグ：`--all -m <machine>`はマシン上のすべてのgrandリポジトリをコピーします（`--include-forks`でフォークも対象になります）。`--bwlimit <rate>`は帯域幅を制限します（`100Mbps`、`12.5M`）。`--checkpoint`は先にリポジトリを凍結します。`--retries <n>`はネットワーク障害後の再試行回数を設定します（既定は3）。`--skip-verify`はsha256の比較を省略します。`--skip-space-check`は、空き容量が足りない可能性がある場合に、拒否せず警告を表示します。

### 中断された実行

状態ファイルの`status`は、実行が検証されるまで`incomplete`（使用不可）のままです。中断された後は、同じコマンドをもう一度実行します。差分だけが送信され、statusが`complete`になった時点で終了コード0で終わります。

### 要件とドライブ

転送には、ローカルでrsync 3.1.3以降が必要で、SFTPへのフォールバックはありません。macOSでは、付属のopenrsyncでは実行できないため、`brew install rsync`を実行します。Windowsでは、rsyncを含むMSYS2をインストールするか、デスクトップアプリを使います。FAT32は4 GiBを超えるファイルを保持できず、実行は拒否されます。スパースファイルに対応していないexFATでは、見かけ上の全サイズがそのまま保存されます。

## バックアップストアからダウンロードする

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store`は、マシンを使わずに、チャンクストアからイメージを再構築します。受け付けるのはリポジトリ名1つだけで、上記のマシンからのダウンロード用フラグは使えません。ストアからの取得は、すべてのチャンクを検証し、自動的に再開するためです。

- **トークン。** `REDIACC_TOKEN`には、`backup:read`と`backup:restore`のスコープが必要です。CLIのログインには`backup:restore`が含まれないため、組織のオーナーまたは管理者として、ポータルのAPI Tokensページでチームを指定してトークンを作成します。
- **スナップショット。** 最新のものが取得されます。`--at <time|snapshot>`で別のものを選べ、`--from <storeId>`で指定した[ストア](/ja/docs/backup-destinations)から読み取ります。
- **再開。** 中断された取得は途中までのコピーを保持し、同じコマンドで続きから再開します。

イメージは`<dir>/<name>.<tag>.<snapshot>.img`に書き込まれます。`<snapshot>`はスナップショットのUTC時刻と短いIDです。スナップショットごとに別のファイルが残り、ダウンロードが他のファイルを変更することはありません。Linux以外では暗号化されたままで、ローカルでは開けないため、`rdc backup upload`でLinuxマシンに送ります。

転送量と容量を節約するには、`--update <file>`で、同じディレクトリにある古いイメージを取得するスナップショットに作り替えます。古いイメージは残らず、出力には両方のスナップショットが表示されます。

## コピーをアップロードして戻す

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload`は、ダウンロードしたイメージをマシンに送り、新しいリポジトリとして登録します。転送は中断後に再開され、マシンはイメージを配置する前に、sha256を確認し、イメージが有効な暗号化リポジトリであることを確かめます。認証情報は、イメージの横にある状態ファイルから取得されます。ファイルを紛失した場合は、`--from-repo <name>`で、認証情報を持つリポジトリを指定します。ほかのフラグ：`--as <name>`はリポジトリ名を指定し、`--datastore <name>`はデータストアを選び、`--up`は起動し、`--bwlimit`と`--retries`はダウンロードと同じで、`--skip-verify`はsha256の比較を省略します。

## 古い転送用スナップショット

強制終了された転送が、スナップショットを残すことがあります。`rdc machine prune <machine>`で削除できます（`--dry-run`で先に一覧を確認できます）。

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [マシン間のコピー](/ja/docs/backup-restore-machine-copy)
- [プルーニング](/ja/docs/pruning)
