---
title: "リポジトリのストレージとサイズ"
description: "リポジトリのサイズを変更し、trimで解放された領域をプールに戻し、マシンにリポジトリを自動で拡張、trimさせます。"
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: ja
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# リポジトリのストレージとサイズ

リポジトリのサイズは、割り当てではなく、最大値です。リポジトリは、実際に書き込まれたデータの分だけ、データストアの領域を使います。管理するツールは3つあります。最大値を変更するresize、解放されたブロックをプールに戻すtrim、そしてその両方を自動で行うサイズポリシーです。

## リサイズ

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand`は、リポジトリがマウントされている間に動作し、縮小はできません。`repo resize`は、先にリポジトリをアンマウントしておく必要があります（`rdc repo down my-app --unmount`）。

## trimで領域を回収する

リポジトリ内のファイルを削除しても、そのリポジトリの領域が空くだけです。`repo trim`は、それらのブロックを、共有のデータストアのプールに、オンラインで、ダウンタイムなしで戻します。

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- アクティブなバックアップ中のリポジトリは、バックアップがそのブロックを参照し続けるため、スキップされて報告されます。
- 最初のtrimの直後に2回目を実行すると、0バイトと報告されます。これは想定どおりです。
- `--docker`は、タグ付きのイメージを削除しません。`--docker-volumes`は、未使用のボリュームも削除します。データが削除されるため、CLIからのみ利用できます。`--docker`は、バックアップ中でも実行されます。

リポジトリのDockerストレージをより徹底的に整理するには、`rdc repo prune`を使います（`--apply`を付けるまではドライランです）。

## 自動サイズポリシー

ポリシーにより、オンラインの自動拡張と、スケジュールされたtrimが有効になります。マシンは、数分ごとにポリシーを適用します。

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| フラグ | 意味 | 既定値 |
|---|---|---|
| `--auto-grow` | ファイルシステムがしきい値を超えると、オンラインで拡張します | オフ |
| `--max-quota` | 自動拡張の上限。`--auto-grow`では必須です。設定することは、プールをオーバープロビジョニングすることへの同意になります | なし |
| `--grow-threshold` | 拡張のきっかけとなる、ファイルシステムの使用率 | 85 |
| `--grow-step` | 1回あたりの拡張量：絶対値（`10G`）またはパーセンテージ（`20%`） | 20% |
| `--grow-when-free-bytes` | 空き容量がこのサイズを下回った場合にも拡張します | オフ |
| `--auto-trim` | スケジュールされたtrimを実行します | オフ |
| `--trim-interval` | trimの最小の間隔（時間） | 24 |

ガードレール：

- プールの空き容量が予備を下回っている場合、自動拡張は拒否されます。
- 自動拡張は、同じリポジトリの2回の拡張の間に待機し、`--max-quota`を超えることはありません。
- 自動で縮小されるものはありません。最大値を減らす作業は、リポジトリをアンマウントして行う手動の`repo resize`のままです。
- リポジトリごとの設定は、マシン全体の既定値を上書きし、`policy set`を繰り返しても、渡したフラグだけが変更されます。

同じコマンドで、[リソース制限](/ja/docs/repositories-limits)も設定します。

## 関連ページ

- [リポジトリ](/ja/docs/repositories)
- [プルーニング](/ja/docs/pruning)
- [監視](/ja/docs/monitoring)
