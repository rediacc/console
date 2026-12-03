---
title: "リポジトリを移行する"
description: "リポジトリを、ダウンタイムを最小限にして別のマシンにライブマイグレーションし、失敗した操作の後に残ったものを整理します。"
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: ja
sourceHash: "b5faaa7a5979dccf"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# リポジトリを移行する

`rdc repo migrate`は、リポジトリを稼働させたまま、あるマシンから別のマシンへ移動します。ダウンタイムは、最後の同期の間だけで、データの書き込み速度によって、通常は数秒から数分です。

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## 移行の流れ

1. **事前コピー。** リポジトリが移行元で稼働を続けている間に、データを転送します。
2. **切り替え。** リポジトリを移行元で停止し、最後の同期で残りの変更を反映して、移行先でリポジトリを起動します。
3. **ルーティングの切り替え。** ルーティングが新しいマシンを指し、DNSが更新されます。`--skip-dns`を指定した場合は更新されません。

既定では、移動が成功すると、移行元のイメージは削除されます。残すには、`--keep-source`を渡します。

![Repository Live Migration](/img/repo-migrate-flow.svg)

## オプション

| オプション | 説明 |
|---|---|
| `--to <place>` | 移行先のマシンまたはクラスター |
| `--provision <provider>` | 先に、`hetzner`や`linode`などのクラウドプロバイダーを通じて、ターゲットをプロビジョニングします |
| `--checkpoint` | CRIUでプロセスのメモリを取得して復元します |
| `--bwlimit <limit>` | `12.5M`、`12Mi`、`100Mbps`などの、転送の上限 |
| `--skip-dns` | DNSレコードを変更しません |
| `--keep-source` | 移動が成功した後も、移行元のイメージを残します |
| `--delta-base <guid>`、`--strategy <strategy>` | 切り替え時の差分の詳細な制御。[差分転送](/ja/docs/repo-branching-delta)を参照してください |

## プッシュか、移行か

| | `repo push` | `repo migrate` |
|---|---|---|
| 操作 | コピー | 移動 |
| 移行元のその後 | 変更なし | `--keep-source`がなければ削除 |
| ダウンタイム | なし | 短い切り替え |
| DNSの更新 | なし | あり（`--skip-dns`を除く） |
| 典型的な用途 | バックアップ、ステージングのクローン | マシンの入れ替え |

## 残ったものを整理する

リポジトリを削除した後や、失敗した操作から復旧した後に、孤立したマウントディレクトリやロックファイルが残ることがあります。プレビューしてから削除します。

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

削除されるのは、対応するリポジトリイメージのないリソースだけで、空でないマウントディレクトリが削除されることはありません。オプションの一覧は、[プルーニング](/ja/docs/pruning)を参照してください。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [ライブマイグレーションのチュートリアル](/ja/docs/tutorial-live-migration)
- [移行ガイド](/ja/docs/migration)
