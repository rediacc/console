---
title: "リポジトリを移行する"
description: "リポジトリを短い停止時間で別のマシンに移行し、失敗した操作の後に残ったものを整理します。"
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: ja
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# リポジトリを移行する

`rdc repo migrate`は、リポジトリをあるマシンから別のマシンへ移動します。最初のコピーは、アプリが稼働している間に作成されます。次にアプリが停止し、それ以降の変更分が送られ、新しいマシンでアプリが起動します。停止時間は、アプリの終了、この最後のコピー、新しいマシンでの起動を合わせたもので、通常は数秒から数分です。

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
| `--checkpoint` | 現時点では受け付けられません。移行先では、アプリはディスクから新しく起動します |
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
