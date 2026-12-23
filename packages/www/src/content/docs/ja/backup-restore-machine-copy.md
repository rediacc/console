---
title: "マシン間のコピー"
description: "リポジトリを別のマシンにプッシュし、プルで戻し、プッシュで残ったものを一覧表示し、マシン間でリポジトリを移行します。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: ja
sourceHash: "19df592b8f855896"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# マシン間のコピー

`rdc repo push`と`rdc repo pull`は、configに登録済みの2台のマシンの間で、暗号化されたリポジトリをSSH経由でコピーします。コピー自体には、アカウントサーバーもクラウドストレージも使いません。どちらのコマンドにも有効なリポジトリライセンスが必要で、無料ライセンスで十分です（[各操作に必要なもの](/ja/docs/subscription-licensing-operations)）。特定時点の履歴が必要な場合は、代わりに[スナップショット](/ja/docs/backup-restore-snapshots)を使います。

各コマンドは、参照（`name`、`name:tag`、`name@machine`）で指定した1つのリポジトリに対して動作します。すべてのリポジトリを対象にする形式はありません。

## プッシュ

```bash
rdc repo push my-app --to server-1
```

イメージは同じGUIDでコピーされるため、これはフォークではなく、バックアップまたは移行です。独立したコピーが必要な場合は、先に`rdc repo fork`を実行して、そのフォークをプッシュします。最初のプッシュはイメージ全体を送ります。以降のプッシュは、保持されているベースイメージとの差分のブロックだけを、フラグなしで送ります。コピーは、稼働中のリポジトリではなく、バックアップのアーティファクトとして置かれます。リポジトリにするには、次のコマンドを使います。

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| オプション | 効果 |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | 宛先。ストレージ名は拒否されます |
| `--provision <provider>` | ターゲットがなければ、クラウドプロバイダーを通じて作成します |
| `--checkpoint` | `rediacc.checkpoint=true`のラベルが付いたコンテナーに対して、先にCRIUチェックポイントを作成します |
| `--force` | 既存のバックアップを上書きします |
| `--bwlimit <limit>` | `10M`など、転送の上限 |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | ベースイメージまたはブロック差分の戦略を明示的に選びます |

## プル

```bash
rdc repo pull my-app --from server-1 --up
```

1. リポジトリがマウントされている場合は、アンマウントします。プルは、ディレクトリベースのリポジトリを除き、マウント中のリポジトリへの上書きを拒否します。
2. プルを実行します。`--from-machine`、`--force`、`--bwlimit`、`--delta-base`、`--strategy`は、プッシュと同じです。
3. `--up`を渡すと、同じコマンドでマウントとデプロイまで行います。渡さない場合は、後で`rdc repo up`を実行します。

## プッシュで残ったものを確認する

```bash
rdc repo list --machine server-1
```

コピーは、その名前で表示されます。GUIDのままの2行目は、次回のプッシュを増分にするために保持されているベースです。`rdc backup list --machine <machine>`が読み取るのは、スケジュールされた実行の`hot/`と`cold/`フォルダーだけなので、プッシュされたコピーは表示されません。

## 移行

```bash
rdc repo migrate my-app@server-1 --to server-2
```

移行は2段階で転送します。リポジトリが稼働している間の一括コピーと、差分のための短い停止です。リポジトリを移動するため、完了後に移行元のイメージは削除されます。残すには`--keep-source`を渡します。プッシュは、移行元に何も手を加えません。

| オプション | 効果 |
|--------|--------|
| `--provision <provider>` | `hetzner`や`linode`などのプロバイダーを通じて、ターゲットを作成します |
| `--checkpoint` | プロセスのメモリも移動します |
| `--skip-dns` | DNSレコードの更新を省略します |
| `--bwlimit`, `--delta-base`, `--strategy` | プッシュと同じです |

## 関連ページ

- [バックアップとリストア](/ja/docs/backup-restore)
- [バックアップのダウンロード](/ja/docs/backup-download)
- [リポジトリ](/ja/docs/repositories)
